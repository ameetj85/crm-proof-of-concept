import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import type { Permissions, Role } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export type CurrentUser = { id: string; name: string; email: string; role: Role };

/** Message is safe to show to the user. */
export class ActionError extends Error {}

/**
 * The signed-in user, or a redirect to /login. Only for the account page and the layout around it:
 * unlike requireUser(), it lets in admins who haven't set up two-factor yet.
 */
export const requireSignedIn = cache(async (): Promise<CurrentUser & { twoFactor: boolean }> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const { id, name, email, role, twoFactorEnabled } = session.user;
  // Anything unexpected falls back to the most restricted role.
  return {
    id,
    name,
    email,
    role: role === "admin" || role === "manager" ? role : "rep",
    twoFactor: twoFactorEnabled === true,
  };
});

/** For every page and action. Admins must have two-factor sign-in: they can see and export everything. */
export async function requireUser(): Promise<CurrentUser> {
  const { twoFactor, ...user } = await requireSignedIn();
  if (user.role === "admin" && !twoFactor) redirect("/account");
  return user;
}

export async function can(user: CurrentUser, permissions: Permissions) {
  const { success } = await auth.api.userHasPermission({
    body: { role: user.role, permissions },
  });
  return success;
}

/** For Server Actions. */
export async function authorize(permissions: Permissions) {
  const user = await requireUser();
  if (!(await can(user, permissions))) {
    throw new ActionError("You don't have permission to do that.");
  }
  return user;
}

/** For pages: hides the page's existence from users without the permission. */
export async function requirePagePermission(permissions: Permissions) {
  const user = await requireUser();
  if (!(await can(user, permissions))) notFound();
  return user;
}

export const isRep = (user: CurrentUser) => user.role === "rep";

/** Spread into every where clause on an owned record. Reps are limited to their own rows. */
export const ownedBy = (user: CurrentUser): { ownerId?: string } => (isRep(user) ? { ownerId: user.id } : {});

/**
 * Companies a user may see at all. Reps also get read-only basics (name, domain, industry) of
 * companies their own contacts or deals belong to. Never use this for update or delete.
 */
export const readableCompany = (user: CurrentUser): Prisma.CompanyWhereInput =>
  isRep(user)
    ? {
        OR: [
          { ownerId: user.id },
          { contacts: { some: { ownerId: user.id } } },
          { deals: { some: { ownerId: user.id } } },
        ],
      }
    : {};

/** Reps see their own activities plus everything logged on a contact or deal they own. */
export const readableActivity = (user: CurrentUser): Prisma.ActivityWhereInput =>
  isRep(user)
    ? {
        OR: [
          { ownerId: user.id },
          { contact: { ownerId: user.id } },
          { deal: { ownerId: user.id } },
          { lead: { ownerId: user.id } },
        ],
      }
    : {};

/** A handoff has two parties: whoever runs the onboarding and whoever owns the deal. */
export const accessibleOnboarding = (user: CurrentUser): Prisma.OnboardingWhereInput =>
  isRep(user) ? { OR: [{ ownerId: user.id }, { deal: { ownerId: user.id } }] } : {};

/** Resolves the owner for a create or update. Only managers and admins may pick someone else. */
export async function resolveOwner(user: CurrentUser, requested: string | null, current?: string) {
  const fallback = current ?? user.id;
  if (!requested || requested === fallback) return fallback;
  if (isRep(user)) throw new ActionError("You can't assign records to another user.");
  const owner = await prisma.user.findFirst({
    where: { id: requested, NOT: { banned: true } },
    select: { id: true },
  });
  if (!owner) throw new ActionError("That owner doesn't exist or is banned.");
  return owner.id;
}
