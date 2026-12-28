import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: 4,
  forbidOnly: !!process.env.CI,
  use: { ...devices["Desktop Chrome"], baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "setup", testMatch: "auth.setup.ts" },
    { name: "e2e", testMatch: "*.spec.ts", testIgnore: "restore.spec.ts", dependencies: ["setup"] },
    // Restoring signs everyone out and rewinds the shared database, so it runs after everything else.
    { name: "restore", testMatch: "restore.spec.ts", dependencies: ["e2e"] },
  ],
  webServer: [
    { command: "tsx tests/mail-server.ts", url: "http://127.0.0.1:3125", reuseExistingServer: false },
    {
      command: `tsx tests/reset-db.ts && next build && next start -p ${PORT}`,
      url: `${baseURL}/login`,
      // Never reuse: a stray server could be pointed at dev.db.
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        DATABASE_URL: "file:./test.db",
        BETTER_AUTH_URL: baseURL,
        E2E: "1",
        BACKUP_DIR: "./tests/.backups",
        // Override .env so tests can never send real email. lib/email.ts also refuses to.
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: "3025",
        SMTP_SECURE: "false",
        SMTP_USER: "test",
        SMTP_PASS: "test",
        EMAIL_FROM: "crm@crm.local",
      },
    },
  ],
});
