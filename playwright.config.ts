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
    { name: "e2e", testMatch: "*.spec.ts", dependencies: ["setup"] },
  ],
  webServer: {
    command: `tsx tests/reset-db.ts && next build && next start -p ${PORT}`,
    url: `${baseURL}/login`,
    // Never reuse: a stray server could be pointed at dev.db.
    reuseExistingServer: false,
    timeout: 180_000,
    env: { DATABASE_URL: "file:./test.db", BETTER_AUTH_URL: baseURL, E2E: "1" },
  },
});
