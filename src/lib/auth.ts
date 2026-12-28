import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { admin, jwt } from "better-auth/plugins";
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

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "sqlite" }),
  // Accounts are only created by accepting an invitation (actions/invitations.ts) or by an admin.
  emailAndPassword: { enabled: true, disableSignUp: true },
  // Off only for the E2E server, where parallel tests sign in from one address.
  ...(process.env.E2E === "1" ? { rateLimit: { enabled: false } } : {}),
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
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
    admin({ ac, roles, defaultRole: "rep", adminRoles: ["admin"] }),
    nextCookies(), // must stay last
  ],
});
