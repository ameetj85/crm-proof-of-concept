import { copyFileSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import Database from "better-sqlite3";
import { PASSWORD, createCompany, invite, openAs, setUpTwoFactor, signIn, totp, unique } from "./helpers";

test.describe.configure({ mode: "serial" });

const FOLDER = "tests/.backups";

test("only admins can reach backups", async ({ browser }) => {
  const admin = await openAs(browser, "admin");
  await admin.goto("/admin/backups");
  await admin.getByRole("button", { name: "Back up now" }).click();
  await expect(admin.getByText("Backup created")).toBeVisible();
  const url = (await admin.getByRole("link", { name: "Download" }).first().getAttribute("href"))!;

  for (const account of ["manager", "rep"] as const) {
    const other = await openAs(browser, account);
    await other.goto("/admin/backups");
    await expect(other.getByRole("heading", { name: "Not found" })).toBeVisible();
    expect((await other.request.get(url)).status()).toBe(404);
  }
  expect((await admin.request.get("/api/backups/..%2F..%2Ftest.db")).status()).toBe(404);
  const file = await (await admin.request.get(url)).body();
  expect(file.subarray(0, 15).toString()).toBe("SQLite format 3");
  expect(file.equals(readFileSync(`${FOLDER}/${url.split("/").pop()}`))).toBe(true);
});

test("an admin backs up, restores, and can undo the restore", async ({ page, browser }) => {
  const email = `restorer-${Date.now()}@crm.local`;
  await page.goto(await invite(await openAs(browser, "admin"), email, "admin"));
  await page.getByLabel("Name").fill("Restoring Admin");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/account$/);
  const { key } = await setUpTwoFactor(page);
  const signBackIn = async () => {
    await expect(page).toHaveURL(/\/login$/);
    await signIn(page, email);
    await page.getByLabel("Code from your authenticator app").fill(totp(key));
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "Team dashboard" })).toBeVisible();
  };
  const shows = async (name: string, visible: boolean) => {
    await page.goto(`/companies?q=${encodeURIComponent(name)}`);
    await expect(page.getByText(visible ? "1 result" : "0 results")).toBeVisible();
  };

  const [kept, later] = [unique("Before backup"), unique("After backup")];
  await createCompany(page, kept);
  await page.goto("/admin/backups");
  await page.getByRole("button", { name: "Back up now" }).click();
  await expect(page.getByText("Backup created")).toBeVisible();
  const name = (await page.locator("tr[data-backup]").first().getAttribute("data-backup"))!;
  await createCompany(page, later);

  // The same backup as if it came from before an app update.
  const older = name.replace(/\d{3}Z\.db$/, "000Z.db").replace(/-20\d\d-/, "-2020-");
  copyFileSync(`${FOLDER}/${name}`, `${FOLDER}/${older}`);
  const db = new Database(`${FOLDER}/${older}`);
  db.exec("delete from _prisma_migrations where migration_name like '%two_factor'");
  db.close();

  await page.goto("/admin/backups");
  const olderRow = page.locator(`tr[data-backup="${older}"]`);
  await expect(olderRow.getByText("Older version")).toBeVisible();
  await expect(olderRow.getByRole("button", { name: "Restore" })).toHaveCount(0);

  const dialog = page.getByRole("dialog");
  await page.locator(`tr[data-backup="${name}"]`).getByRole("button", { name: "Restore" }).click();
  await dialog.getByLabel("Your current password").fill("wrong-password");
  await dialog.getByRole("button", { name: "Restore" }).click();
  await expect(dialog.getByText("That password isn't right.")).toBeVisible();
  await dialog.getByLabel("Your current password").fill(PASSWORD);
  await dialog.getByRole("button", { name: "Restore" }).click();

  await signBackIn();
  await shows(kept, true);
  await shows(later, false);
  await page.goto("/admin/audit?type=backup");
  await expect(page.getByRole("cell", { name: "backup.restore", exact: true })).toHaveCount(1);
  const rep = await openAs(browser, "rep");
  await rep.goto("/dashboard");
  await expect(rep).toHaveURL(/\/login$/);

  await page.goto("/admin/backups");
  await page
    .getByRole("row", { name: /Safety copy/ })
    .getByRole("button", { name: "Restore" })
    .click();
  await dialog.getByLabel("Your current password").fill(PASSWORD);
  await dialog.getByRole("button", { name: "Restore" }).click();
  await signBackIn();
  await shows(later, true);
});

test("a backup that would lock the admin out is refused", async ({ page }) => {
  // Everyone was signed out by the restore above, so use a session of our own.
  const db = new Database("test.db", { timeout: 10_000 });
  const email = "restorer-late@crm.local";
  const source = db.prepare("select * from User where email like 'restorer-%' limit 1").get() as {
    id: string;
  };
  const account = db.prepare("select * from Account where userId = ?").get(source.id) as { id: string };
  const insert = (table: string, row: Record<string, unknown>) =>
    db
      .prepare(
        `insert into "${table}" (${Object.keys(row)
          .map((k) => `"${k}"`)
          .join()}) values (${Object.keys(row)
          .map(() => "?")
          .join()})`,
      )
      .run(...Object.values(row));
  insert("User", { ...source, id: "late", email, twoFactorEnabled: 0 });
  insert("Account", { ...account, id: "late", userId: "late", accountId: "late" });
  db.close();

  await signIn(page, email);
  await expect(page).toHaveURL(/\/account$/);
  await setUpTwoFactor(page);
  await page.goto("/admin/backups");
  await page.getByRole("button", { name: "Restore" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Your current password").fill(PASSWORD);
  await dialog.getByRole("button", { name: "Restore" }).click();
  await expect(dialog.getByText("restoring it would lock you out")).toBeVisible();
});
