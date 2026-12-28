"use server";

import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { parseForm, runAction } from "@/lib/action";
import { ActionError, authorize } from "@/lib/access";
import { audit } from "@/lib/audit";
import { auth } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { invitationEmail } from "@/lib/invitation-email";
import { issueInvitation, pendingInvitation } from "@/lib/invitations";
import type { Role } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { acceptInviteSchema, inviteSchema } from "@/types/crm";

export async function inviteUser(formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ user: ["create", "set-role"] });
    const { email, role } = parseForm(inviteSchema, formData);
    if (await prisma.user.count({ where: { email } })) {
      throw new ActionError("Someone with that email already has an account.");
    }
    const { link, expiresAt } = await issueInvitation(email, role, user.name);
    const result = await sendEmail(invitationEmail({ email, role, invitedBy: user.name, link, expiresAt }));
    const note = result.sent ? "" : " (email not sent)";
    await audit(prisma, user, "invitation.create", email, `Invited ${email} as ${role}${note}`);
    // The invitation is valid either way, so always offer the link.
    const label = result.sent
      ? `Invitation emailed to ${email}. You can also share this link. It works once, for 7 days.`
      : `The email wasn't sent. ${result.reason} The invitation is still valid, so you can send ${email} this link yourself. It works once, for 7 days.`;
    return { secret: { label, value: link } };
  });
}

export async function revokeInvitation(id: string) {
  return runAction(async () => {
    const user = await authorize({ user: ["create"] });
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.invitation.updateMany({
        where: { id: String(id), acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (!count) throw new ActionError("That invitation is no longer pending.");
      const { email } = await tx.invitation.findUniqueOrThrow({ where: { id } });
      await audit(tx, user, "invitation.revoke", email, `Revoked the invitation for ${email}`);
    });
    return { message: "Invitation revoked" };
  });
}

/** Public: the token is the authorization. Email and role come from the invitation, never the form. */
export async function acceptInvitation(token: string, formData: FormData) {
  return runAction(async () => {
    const { name, password } = parseForm(acceptInviteSchema, formData);
    const where = pendingInvitation(String(token));
    const invitation = await prisma.invitation.findFirst({ where });
    // Claiming it in one statement means two simultaneous submissions can't both succeed.
    const { count } = await prisma.invitation.updateMany({ where, data: { acceptedAt: new Date() } });
    if (!invitation || !count) throw new ActionError("This invitation is invalid or has expired.");

    const { email } = invitation;
    try {
      const { user } = await auth.api.createUser({
        body: { email, name, password, role: invitation.role as Role },
      });
      await prisma.auditLog.create({
        data: {
          actorId: user.id,
          actorName: name,
          action: "invitation.accept",
          entityType: "invitation",
          entityId: email,
          summary: `${email} joined as ${invitation.role}`,
        },
      });
    } catch (error) {
      await prisma.invitation.update({ where: { id: invitation.id }, data: { acceptedAt: null } });
      if (error instanceof APIError) throw new ActionError(error.message);
      throw error;
    }
    await auth.api.signInEmail({ body: { email, password }, headers: await headers() });
    return { redirectTo: "/dashboard" };
  });
}
