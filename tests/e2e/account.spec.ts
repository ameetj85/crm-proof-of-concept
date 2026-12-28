import { expect, test, type Browser, type Page } from "@playwright/test";
import { PASSWORD, acceptInvite, invite, openAs, setUpTwoFactor, signIn, totp } from "./helpers";

const NEW_PASSWORD = "a-better-password";
const visitor = async (browser: Browser) => (await browser.newContext({ storageState: undefined })).newPage();
const dashboard = (page: Page) => page.getByRole("heading", { name: /dashboard/i });

async function newUser(browser: Browser, label: string) {
  const email = `${label}-${Date.now()}@crm.local`;
  const admin = await openAs(browser, "admin");
  const page = await visitor(browser);
  await acceptInvite(page, await invite(admin, email), "Test Person");
  return { email, admin, page };
}

const inbox = async (page: Page, to: string) =>
  (await page.request.get(`http://127.0.0.1:3125/?to=${to}`)).json();

test("an admin can't do anything until two-factor is set up, then needs a code to sign in", async ({
  page,
  browser,
}) => {
  const email = `new-admin-${Date.now()}@crm.local`;
  await page.goto(await invite(await openAs(browser, "admin"), email, "admin"));
  await page.getByLabel("Name").fill("New Admin");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/account$/);

  for (const path of ["/dashboard", "/admin/users", "/api/export/contacts"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/account$/);
  }
  expect((await page.request.get("/api/auth/admin/list-users")).status()).toBe(403);

  const { key, codes } = await setUpTwoFactor(page);
  expect(codes).toHaveLength(10);
  expect((await page.request.get("/api/auth/admin/list-users")).status()).toBe(200);
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, email);
  await expect(page).toHaveURL(/\/two-factor$/);
  await page.goto("/dashboard"); // the password alone isn't enough
  await expect(page).toHaveURL(/\/login$/);

  await signIn(page, email);
  await page.getByLabel("Code from your authenticator app").fill("000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("That code isn't right.")).toBeVisible();
  await page.getByLabel("Code from your authenticator app").fill(totp(key));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(dashboard(page)).toBeVisible();

  for (const works of [true, false]) {
    const other = await visitor(browser);
    await signIn(other, email);
    await other.getByRole("button", { name: "Use a backup code" }).click();
    await other.getByLabel("Backup code").fill(codes[0]);
    await other.getByRole("button", { name: "Sign in" }).click();
    await expect(works ? dashboard(other) : other.getByText("it was already used")).toBeVisible();
  }
});

test("a forgotten password is reset by email, once, and signs out other devices", async ({ browser }) => {
  const { email, page: signedIn } = await newUser(browser, "forgot");
  const page = await visitor(browser);
  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Forgot password" })).toBeVisible();
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByText(`If ${email} has an account, a reset link is on its way.`)).toBeVisible();

  const resetMail = async () =>
    (await inbox(page, email)).find((m: { subject: string }) => m.subject === "Reset your CRM password");
  await expect.poll(resetMail).toBeTruthy();
  const link = (await resetMail()).html.match(/href="([^"]+)"/)[1].replaceAll("&#38;", "&");

  await page.goto(link);
  await page.getByLabel("New password").fill("short");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Use at least 8 characters." })).toBeVisible();
  await page.getByLabel("New password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await signedIn.goto("/dashboard");
  await expect(signedIn).toHaveURL(/\/login$/);
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Link expired" })).toBeVisible();
  await signIn(page, email);
  await expect(page.getByRole("alert").filter({ hasText: /invalid/i })).toBeVisible();
  await signIn(page, email, NEW_PASSWORD);
  await expect(dashboard(page)).toBeVisible();
});

test("asking for a reset doesn't reveal whether an account exists", async ({ page }) => {
  const email = `nobody-${Date.now()}@crm.local`;
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByText(`If ${email} has an account, a reset link is on its way.`)).toBeVisible();
  await page.goto("/reset-password?token=guess");
  await expect(page.getByRole("heading", { name: "Link expired" })).toBeVisible();
  expect(await inbox(page, email)).toEqual([]);
});

test("changing a password keeps this device signed in and signs out the others", async ({ browser }) => {
  const { email, page } = await newUser(browser, "change");
  const other = await visitor(browser);
  await signIn(other, email);
  await expect(dashboard(other)).toBeVisible();

  await page.getByRole("link", { name: /Test Person/ }).click();
  await page.getByLabel("Current password").fill("wrong-password");
  await page.getByLabel("New password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("That password isn't right.")).toBeVisible();
  await page.getByLabel("Current password").fill(PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed")).toBeVisible();

  await page.goto("/dashboard");
  await expect(dashboard(page)).toBeVisible();
  await other.goto("/dashboard");
  await expect(other).toHaveURL(/\/login$/);
});

test("an admin helps someone who lost their phone and password, and it's audited", async ({ browser }) => {
  const { email, admin, page } = await newUser(browser, "lost");
  await page.goto("/account");
  await setUpTwoFactor(page);

  await admin.goto("/admin/users");
  await admin.getByRole("button", { name: `Reset two-factor for ${email}` }).click();
  await admin.getByRole("alertdialog").getByRole("button", { name: "Reset two-factor" }).click();
  await expect(admin.getByRole("button", { name: `Reset two-factor for ${email}` })).toHaveCount(0);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);

  await admin.getByRole("button", { name: `Reset password for ${email}` }).click();
  // Kept, so the test can replay it as a rep.
  const sent = admin.waitForRequest((r) => r.method() === "POST" && Boolean(r.headers()["next-action"]));
  await admin.getByRole("button", { name: "Create link" }).click();
  const link = await admin.getByLabel("Value to copy").inputValue();

  const request = await sent;
  const rep = await openAs(browser, "rep");
  await rep.goto("/dashboard");
  const { "next-action": action, "content-type": type } = request.headers();
  const replay = await rep.request.post("/admin/users", {
    headers: { "next-action": action, "content-type": type, origin: new URL(request.url()).origin },
    data: request.postDataBuffer()!,
  });
  const reply = await replay.text();
  expect(reply).not.toContain("reset-password?token=");
  expect(reply).toContain("permission");

  await page.goto(link);
  await page.getByLabel("New password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, email, NEW_PASSWORD);
  await expect(dashboard(page)).toBeVisible();

  await admin.goto(`/admin/audit?q=${encodeURIComponent(email)}`);
  for (const name of ["user.reset-two-factor", "user.reset-link", "user.reset-password"]) {
    await expect(admin.getByRole("cell", { name, exact: true })).toHaveCount(1);
  }
});
