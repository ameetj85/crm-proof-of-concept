export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.E2E !== "1") {
    const { scheduleBackups } = await import("./lib/backup");
    scheduleBackups();
    const { scheduleReminders } = await import("./lib/reminders");
    scheduleReminders();
    const { scheduleGoogleSync } = await import("./lib/google");
    scheduleGoogleSync();
  }
}
