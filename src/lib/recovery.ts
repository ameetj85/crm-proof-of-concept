import { randomBytes } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { passwordResetUrl, RESET_MINUTES } from "@/lib/password-reset-email";

// No "server-only" here: `npm run recover` imports this file too.

/** The same single-use token that a "Forgot password" email carries, for when email isn't an option. */
export async function createPasswordResetLink(userId: string) {
  const token = randomBytes(24).toString("base64url");
  const { internalAdapter } = await auth.$context;
  await internalAdapter.createVerificationValue({
    value: userId,
    identifier: `reset-password:${token}`,
    expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000),
  });
  return passwordResetUrl(token);
}

export async function isResetTokenValid(token: string) {
  const { internalAdapter } = await auth.$context;
  const found = await internalAdapter.findVerificationValue(`reset-password:${token}`);
  return Boolean(found && found.expiresAt > new Date());
}

/** For a lost phone. Signs the person out too, in case the phone was stolen. */
export async function turnOffTwoFactor(tx: Prisma.TransactionClient, userId: string) {
  await tx.twoFactor.deleteMany({ where: { userId } });
  await tx.session.deleteMany({ where: { userId } });
  await tx.user.update({ where: { id: userId }, data: { twoFactorEnabled: false } });
}
