import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { sendTaskReminders } from "../src/lib/reminders";

/** Sends today's task emails now, to anyone who hasn't had theirs yet. */
async function main() {
  const { sent, problem } = await sendTaskReminders();
  console.log(`Sent ${sent} task reminder${sent === 1 ? "" : "s"}.`);
  if (problem) {
    console.error(problem);
    process.exitCode = 1;
  }
}

main().finally(() => prisma.$disconnect());
