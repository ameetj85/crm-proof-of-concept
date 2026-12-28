import { sendEmail } from "@/lib/email";
import { buttonEmail, escapeHtml } from "@/lib/email-layout";
import { formatDay } from "@/lib/format";
import { prisma } from "@/lib/prisma";

// No "server-only" here: prisma/remind.ts imports this.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const LISTED = 30;

/** The hour the daily email goes out, in the server's time zone. */
function reminderHour() {
  const hour = Number(process.env.REMINDER_HOUR || 8);
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 8;
}

/** The server's calendar date, as YYYY-MM-DD. */
function localDate(now: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

type DueTask = { title: string; dueDate: Date | null };

function reminderEmail(to: string, overdue: DueTask[], due: DueTask[]) {
  const link = `${process.env.BETTER_AUTH_URL || "http://localhost:3000"}/tasks`;
  const counts = [due.length && `${due.length} due today`, overdue.length && `${overdue.length} overdue`];
  const subject = `Your tasks: ${counts.filter(Boolean).join(", ")}`;
  const groups = [
    { title: "Overdue", tasks: overdue, line: (t: DueTask) => `${t.title} (due ${formatDay(t.dueDate)})` },
    { title: "Due today", tasks: due, line: (t: DueTask) => t.title },
  ].filter((g) => g.tasks.length);
  const lines = (g: (typeof groups)[number]) => [
    ...g.tasks.slice(0, LISTED).map(g.line),
    ...(g.tasks.length > LISTED ? [`and ${g.tasks.length - LISTED} more`] : []),
  ];
  const off = "You can turn this email off under My account.";
  return {
    to,
    subject,
    text: [
      ...groups.map((g) => [`${g.title}:`, ...lines(g).map((l) => `- ${l}`)].join("\n")),
      `Open your tasks: ${link}`,
      off,
    ].join("\n\n"),
    html: buttonEmail({
      heading: "Your tasks for today",
      intro: groups
        .map(
          (g) =>
            `<strong>${g.title}</strong><br>${lines(g)
              .map((l) => `&bull; ${escapeHtml(l)}`)
              .join("<br>")}`,
        )
        .join("<br><br>"),
      button: "Open your tasks",
      link,
      outro: "Tasks you complete or archive drop off this list.",
      ignore: off,
    }),
  };
}

/**
 * Emails everyone their open tasks that are due or overdue, at most once a day each. Returns a
 * reason if the mail server failed; those people are tried again on the next call.
 */
export async function sendTaskReminders(now = new Date()): Promise<{ sent: number; problem?: string }> {
  const date = localDate(now);
  const today = new Date(`${date}T00:00:00.000Z`); // how due dates are stored
  const notYet = { OR: [{ taskEmailSentOn: null }, { taskEmailSentOn: { not: date } }] };
  const open = { completedAt: null, archivedAt: null, dueDate: { lte: today } };
  const users = await prisma.user.findMany({
    where: { taskEmails: true, NOT: { banned: true }, tasks: { some: open }, ...notYet },
    select: {
      id: true,
      email: true,
      taskEmailSentOn: true,
      tasks: { where: open, orderBy: { dueDate: "asc" }, select: { title: true, dueDate: true } },
    },
  });
  let sent = 0;
  for (const user of users) {
    // Claimed before sending, so two runs at once can't both email someone.
    const { count } = await prisma.user.updateMany({
      where: { id: user.id, ...notYet },
      data: { taskEmailSentOn: date },
    });
    if (!count) continue;
    const isOverdue = (t: DueTask) => t.dueDate !== null && t.dueDate < today;
    const result = await sendEmail(
      reminderEmail(
        user.email,
        user.tasks.filter(isOverdue),
        user.tasks.filter((t) => !isOverdue(t)),
      ),
    );
    if (result.sent) sent++;
    else if (!result.badAddress) {
      // The mail server is the problem, so everyone else's would fail too.
      await prisma.user.update({
        where: { id: user.id },
        data: { taskEmailSentOn: user.taskEmailSentOn },
      });
      return { sent, problem: result.reason };
    }
  }
  return { sent };
}

const globalForReminders = globalThis as unknown as { reminderTimer?: NodeJS.Timeout };

/** Started once per server by src/instrumentation.ts. */
export function scheduleReminders() {
  if (globalForReminders.reminderTimer) return;
  let waitUntil = 0;
  const run = async () => {
    const now = new Date();
    if (now.getHours() < reminderHour() || now.getTime() < waitUntil) return;
    try {
      await prisma.notification.deleteMany({
        where: { createdAt: { lt: new Date(now.getTime() - 90 * DAY) } },
      });
      const { sent, problem } = await sendTaskReminders(now);
      if (sent) console.log(`Sent ${sent} task reminder${sent === 1 ? "" : "s"}`);
      if (!problem) return;
      console.error(`TASK REMINDERS NOT SENT: ${problem}`);
    } catch (error) {
      console.error("TASK REMINDERS NOT SENT:", error);
    }
    // Repeated failed sign-ins can get a mail account locked.
    waitUntil = now.getTime() + 60 * MINUTE;
  };
  globalForReminders.reminderTimer = setInterval(run, 10 * MINUTE);
  globalForReminders.reminderTimer.unref();
  void run();
}
