import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { RESET_MINUTES } from "../src/lib/password-reset-email";
import { createPasswordResetLink, turnOffTwoFactor } from "../src/lib/recovery";

// Gets someone back in when no admin can help them from the Users page.
async function main() {
  const [email, flag] = process.argv.slice(2);
  if (!email || (flag && flag !== "reset-2fa")) {
    throw new Error("Usage: npm run recover -- <email> [reset-2fa]");
  }
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) throw new Error("Nobody has an account with that email.");
  await prisma.$transaction(async (tx) => {
    if (flag) await turnOffTwoFactor(tx, user.id);
    await tx.auditLog.create({
      data: {
        actorName: "Command line",
        action: flag ? "user.reset-two-factor" : "user.reset-link",
        entityType: "user",
        entityId: user.id,
        summary: `${flag ? "Turned off two-factor and created" : "Created"} a password reset link for ${user.email}`,
      },
    });
  });
  if (flag) console.log("Two-factor sign-in is off for this account.");
  console.log(`Choose a new password within ${RESET_MINUTES} minutes:`);
  console.log(await createPasswordResetLink(user.id));
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
