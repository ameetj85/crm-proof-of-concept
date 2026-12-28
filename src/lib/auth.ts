import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { admin, jwt, twoFactor } from "better-auth/plugins";
import { after } from "next/server";
import { sendEmail } from "@/lib/email";
import { passwordResetEmail, RESET_MINUTES } from "@/lib/password-reset-email";
import { ac, roles } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

/** Admin endpoints that change something. Audited here so direct HTTP calls are covered too. */
const AUDITED_ADMIN_PATHS = new Set([
  "/admin/set-role",
  "/admin/create-user",
  "/admin/update-user",
  "/admin/ban-user",
  "/admin/unban-user",
  "/admin/remove-user",
  "/admin/set-user-password",
  "/admin/impersonate-user",
  "/admin/revoke-user-session",
  "/admin/revoke-user-sessions",
]);

/** Paths on which Better Auth updates the user only to turn two-factor on or off. */
const TWO_FACTOR_CHANGES: Record<string, string> = {
  "/two-factor/verify-totp": "Turned on two-factor sign-in",
  "/two-factor/disable": "Turned off two-factor sign-in",
};

const auditSelf = (user: { id: string; name: string }, action: string, summary: string) =>
  prisma.auditLog.create({
    data: { actorId: user.id, actorName: user.name, action, entityType: "user", entityId: user.id, summary },
  });

export const auth = betterAuth({
  appName: "CRM",
  database: prismaAdapter(prisma, { provider: "sqlite" }),
  // Accounts are only created by accepting an invitation (actions/invitations.ts) or by an admin.
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    resetPasswordTokenExpiresIn: RESET_MINUTES * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, token }) => {
      // Sent after the response, so its timing doesn't reveal which addresses have accounts.
      after(() => sendEmail(passwordResetEmail(user.email, token)));
    },
    onPasswordReset: async ({ user }) => {
      await auditSelf(
        user,
        "user.reset-password",
        `Chose a new password for ${user.email} with a reset link`,
      );
    },
  },
  databaseHooks: {
    user: {
      update: {
        after: async (user, ctx) => {
          const summary = TWO_FACTOR_CHANGES[ctx?.path ?? ""];
          if (summary) await auditSelf(user, "user.two-factor", summary);
        },
      },
    },
  },
  // Off only for the E2E server, where parallel tests sign in from one address.
  ...(process.env.E2E === "1" ? { rateLimit: { enabled: false } } : {}),
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // Pages and actions check this in requireUser(). This covers direct calls to the admin API.
      if (ctx.path.startsWith("/admin/") && ctx.headers) {
        const session = await getSessionFromCtx(ctx);
        if (session?.user.role === "admin" && !session.user.twoFactorEnabled) {
          throw new APIError("FORBIDDEN", { message: "Set up two-factor sign-in first" });
        }
      }
      const changesRole =
        ctx.path === "/admin/set-role" ||
        (ctx.path === "/admin/update-user" && ctx.body?.data?.role !== undefined);
      if (!changesRole) return;
      const session = await getSessionFromCtx(ctx);
      if (session && session.user.id === ctx.body?.userId) {
        // Prevents the last admin from locking everyone out.
        throw new APIError("BAD_REQUEST", { message: "You cannot change your own role" });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/change-password" && !(ctx.context.returned instanceof Error)) {
        const changed = ctx.context.newSession ?? (await getSessionFromCtx(ctx));
        if (changed) await auditSelf(changed.user, "user.change-password", "Changed their password");
        return;
      }
      if (!AUDITED_ADMIN_PATHS.has(ctx.path)) return;
      if (ctx.context.returned instanceof Error) return;
      const session = await getSessionFromCtx(ctx);
      if (!session) return;
      const targetId = String(ctx.body?.userId ?? ctx.body?.email ?? "");
      const target = await prisma.user.findFirst({
        where: { OR: [{ id: targetId }, { email: targetId.toLowerCase() }] },
        select: { id: true, email: true },
      });
      const action = ctx.path.replace("/admin/", "");
      const role = ctx.body?.role ?? ctx.body?.data?.role;
      await prisma.auditLog.create({
        data: {
          actorId: session.user.id,
          actorName: session.user.name,
          action: `user.${action}`,
          entityType: "user",
          entityId: target?.id ?? targetId,
          summary: `${action} ${target?.email ?? targetId}${role ? ` → ${role}` : ""}`,
        },
      });
    }),
  },
  plugins: [
    jwt({
      jwt: {
        definePayload: ({ user }) => ({ id: user.id, email: user.email, role: user.role }),
      },
    }),
    twoFactor({ issuer: "CRM" }),
    admin({ ac, roles, defaultRole: "rep", adminRoles: ["admin"] }),
    nextCookies(), // must stay last
  ],
});
