import { hashToken, newToken } from "@/lib/tokens";
import { prisma } from "@/lib/prisma";

const VALID_DAYS = 7;

/** Creates an invitation, replacing any pending one for the same address. */
export async function issueInvitation(email: string, role: string, invitedBy: string) {
  const token = newToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + VALID_DAYS * 86_400_000);
  await prisma.$transaction([
    prisma.invitation.updateMany({
      where: { email, acceptedAt: null, revokedAt: null },
      data: { revokedAt: now },
    }),
    prisma.invitation.create({
      data: {
        email,
        role,
        invitedBy,
        tokenHash: hashToken(token),
        expiresAt,
      },
    }),
  ]);
  const link = new URL(`/register?token=${token}`, process.env.BETTER_AUTH_URL).toString();
  return { link, expiresAt };
}

export const pendingInvitation = (token: string) => ({
  tokenHash: hashToken(token),
  acceptedAt: null,
  revokedAt: null,
  expiresAt: { gt: new Date() },
});
