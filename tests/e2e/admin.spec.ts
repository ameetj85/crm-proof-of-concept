import { expect, test } from "@playwright/test";
import { acceptInvite, invite, signIn, stateFile, submitDialog, unique } from "./helpers";

test.use({ storageState: stateFile("admin") });

test("admin changes a role, bans and unbans, and it's all audited", async ({ page, browser }) => {
  const email = `managed-${Date.now()}@crm.local`;
  const other = await (await browser.newContext({ storageState: undefined })).newPage();
  await acceptInvite(other, await invite(page, email), "Managed User");

  await page.goto("/admin/users");
  await page.getByLabel(`Role for ${email}`).selectOption("manager");
  await expect(page.getByText("Role updated")).toBeVisible();
  await other.reload();
  await expect(other.getByRole("heading", { name: "Team dashboard" })).toBeVisible();

  await page.getByRole("button", { name: `Ban ${email}` }).click();
  await page.getByRole("button", { name: "Ban user" }).click();
  await expect(page.getByRole("button", { name: `Unban ${email}` })).toBeVisible();
  await other.reload();
  await expect(other).toHaveURL(/\/login$/);
  await signIn(other, email);
  await expect(other.getByRole("alert").filter({ hasText: /banned/i })).toBeVisible();

  await page.getByRole("button", { name: `Unban ${email}` }).click();
  await expect(page.getByRole("button", { name: `Ban ${email}`, exact: true })).toBeVisible();

  await page.goto(`/admin/audit?q=${encodeURIComponent(email)}`);
  for (const action of ["user.set-role", "user.ban-user", "user.unban-user"]) {
    await expect(page.getByRole("cell", { name: action, exact: true })).toHaveCount(1);
  }
});

test("admin can't change their own role", async ({ page, baseURL }) => {
  await page.goto("/admin/users");
  await expect(page.getByLabel("Role for admin@crm.local")).toBeDisabled();
  const session = await (await page.request.get("/api/auth/get-session")).json();
  const response = await page.request.post("/api/auth/admin/set-role", {
    headers: { origin: baseURL! },
    data: { userId: session.user.id, role: "rep" },
  });
  expect(response.status()).toBe(400);
});

test("admin adds, reorders, renames and deletes a stage", async ({ page }) => {
  const name = unique("Demo");
  await page.goto("/admin/pipeline");
  await page.getByRole("button", { name: "New stage" }).click();
  await submitDialog(page, "Create stage", async (d) => {
    await d.getByLabel("Name").fill(name);
    await d.getByLabel("Win probability (%)").fill("30");
  });
  await expect(page.getByRole("row").last()).toContainText(name);
  await page.getByRole("button", { name: `Move ${name} up` }).click();
  await expect(page.getByRole("row").last()).not.toContainText(name);

  const renamed = unique("Pilot");
  await page.getByRole("button", { name: `Edit ${name}` }).click();
  await submitDialog(page, "Save", (d) => d.getByLabel("Name").fill(renamed));
  await expect(page.getByRole("cell", { name: renamed, exact: true })).toBeVisible();
  await page.getByRole("button", { name: `Delete ${renamed}` }).click();
  await page.getByRole("button", { name: "Delete stage" }).click();
  await expect(page.getByRole("cell", { name: renamed, exact: true })).toHaveCount(0);

  // A stage in use can't be deleted.
  await page.getByRole("button", { name: "Delete Closed Won" }).click();
  await page.getByRole("button", { name: "Delete stage" }).click();
  await expect(page.getByText(/still has \d+ deal/)).toBeVisible();
});
