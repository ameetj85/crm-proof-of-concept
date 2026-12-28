import { expect, test } from "@playwright/test";
import Database from "better-sqlite3";
import { stateFile, submitDialog, unique } from "./helpers";

test.use({ storageState: stateFile("rep") });

test("a page that fails explains itself, keeps the menu and recovers", async ({ page }) => {
  await page.goto("/leads");
  await page.getByRole("button", { name: "New lead" }).click();
  const name = unique("Broken");
  await submitDialog(page, "Create lead", async (d) => {
    await d.getByLabel("First name").fill(name);
    await d.getByLabel("Last name").fill("Tester");
    await d.getByLabel("Email").fill(`${name.replace(" ", "-")}@example.com`);
  });
  await page.waitForURL(/\/leads\/\w+/);
  const id = page.url().split("/").pop()!;

  // An unreadable date on this lead only, so no other test's pages are affected.
  const db = new Database("test.db", { timeout: 10_000 });
  try {
    db.prepare(
      "insert into LeadEvent (id, type, createdAt, leadId) values (?, 'email_open', 'garbage', ?)",
    ).run(`broken-${id}`, id);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Contacts" })).toBeVisible();
    await expect(page.getByText("garbage")).toHaveCount(0);

    db.prepare("delete from LeadEvent where id = ?").run(`broken-${id}`);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
  } finally {
    db.close();
  }
});

test("an unknown address shows the app's own not-found page", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
