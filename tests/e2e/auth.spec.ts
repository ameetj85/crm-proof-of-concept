import { expect, test } from "@playwright/test";
import { ACCOUNTS, PASSWORD, acceptInvite, invite, openAs, signIn } from "./helpers";

test("signed-out visitors are sent to login", async ({ page }) => {
  for (const path of ["/dashboard", "/contacts", "/deals/anything", "/admin/users"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("a forged session cookie doesn't get past the page check", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "better-auth.session_token", value: "forged.token", url: baseURL! }]);
  await page.goto("/contacts");
  await expect(page).toHaveURL(/\/login$/);
});

test("an invited person joins with the invited role, once", async ({ page, browser }) => {
  const email = `invited-${Date.now()}@crm.local`;
  const link = await invite(await openAs(browser, "admin"), email, "manager");
  await acceptInvite(page, link, "Invited Person");
  await expect(page.getByRole("heading", { name: "Team dashboard" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Audit log" })).toHaveCount(0);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Invitation needed" })).toBeVisible();
  await signIn(page, email);
  await expect(page.getByRole("heading", { name: "Team dashboard" })).toBeVisible();
});

test("nobody can register without a valid invitation", async ({ page, request, baseURL }) => {
  for (const path of ["/register", "/register?token=guess"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Invitation needed" })).toBeVisible();
    await expect(page.locator("form, input")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Create account" })).toHaveCount(0);
  }
  const email = `sneaky-${Date.now()}@crm.local`;
  const headers = { origin: baseURL! };
  const data = { name: "Sneaky", email, password: PASSWORD, role: "admin" };
  for (const path of ["/api/auth/sign-up/email", "/api/auth/admin/create-user"]) {
    expect((await request.post(path, { headers, data })).ok()).toBe(false);
  }
  const signInAttempt = await request.post("/api/auth/sign-in/email", {
    headers,
    data: { email, password: PASSWORD },
  });
  expect(signInAttempt.ok()).toBe(false);
});

test("revoked and replaced invitations stop working, even with the form already open", async ({
  page,
  browser,
}) => {
  const admin = await openAs(browser, "admin");
  const email = `revoked-${Date.now()}@crm.local`;
  const first = await invite(admin, email);
  const second = await invite(admin, email);
  await page.goto(first);
  await expect(page.getByRole("heading", { name: "Invitation needed" })).toBeVisible();

  await page.goto(second);
  await page.getByLabel("Name").fill("Too Late");
  await page.getByLabel("Password").fill(PASSWORD);
  await admin.goto("/admin/users");
  await admin.getByRole("button", { name: `Revoke ${email}` }).click();
  await expect(admin.getByText("Invitation revoked")).toBeVisible();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("This invitation is invalid or has expired.")).toBeVisible();
});

test("a wrong password shows an error", async ({ page }) => {
  await signIn(page, ACCOUNTS.rep, "wrong-password");
  await expect(page.getByRole("alert").filter({ hasText: /invalid/i })).toBeVisible();
});

test("JWT and JWKS endpoints work", async ({ request }) => {
  await request.post("/api/auth/sign-in/email", { data: { email: ACCOUNTS.rep, password: PASSWORD } });
  const { token } = await (await request.get("/api/auth/token")).json();
  const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  expect(claims).toMatchObject({ email: ACCOUNTS.rep, role: "rep" });
  const { keys } = await (await request.get("/api/auth/jwks")).json();
  expect(keys.length).toBeGreaterThan(0);
});
