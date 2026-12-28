import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { createContact, openAs, stateFile, submitDialog, unique } from "./helpers";

test.use({ storageState: stateFile("rep") });

const word = (label: string) => unique(label).replace(" ", "");
const phone = () => `555${Math.floor(1_000_000 + Math.random() * 8_999_999)}`;

async function upload(page: Page, csv: string) {
  await page.getByRole("button", { name: "Import CSV" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("CSV file")
    .setInputFiles({ name: "data.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  return dialog.getByRole("status");
}

async function download(page: Page) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Export CSV" }).click(),
  ]);
  return readFile(await file.path(), "utf8");
}

test("CSV import reports each row, and export matches the filter and is formula-safe", async ({ page }) => {
  const tag = word("batch").toLowerCase();
  const company = unique("Importco");
  const number = phone();
  await page.goto("/contacts");
  const status = await upload(
    page,
    [
      "First Name,last_name,Email,Phone,Company,Tags",
      `Uma,"Quote, Jr",${tag}-1@import.example,+1 ${number},${company},${tag}`,
      `Vic,Import,${tag}-2@import.example,,${company.toUpperCase()},${tag}`,
      `Wes,Import,${tag}-1@import.example,,,${tag}`,
      `Xia,Import,not-an-email,,,${tag}`,
      `=HYPERLINK(1),Import,${tag}-3@import.example,,,${tag}`,
    ].join("\n"),
  );
  await expect(status).toContainText("3 imported, 1 skipped as duplicates, 1 with errors");
  await expect(status).toContainText("Line 5: Enter a valid email");

  await page.goto(`/companies?q=${encodeURIComponent(company)}`);
  await expect(page.getByText("1 result", { exact: true })).toBeVisible();

  await page.goto(`/contacts?tag=${tag}`);
  await expect(page.getByText("3 results")).toBeVisible();
  const csv = await download(page);
  expect(csv.trim().split(/\r?\n/)).toHaveLength(4);
  expect(csv).toContain('"Quote, Jr"');
  expect(csv).toContain("'=HYPERLINK(1)");
});

test("exports only contain the rep's own records", async ({ page, browser }) => {
  const name = word("Hidden");
  await createContact(await openAs(browser, "rep2"), name);
  const mine = await (await page.request.get("/api/export/contacts")).text();
  expect(mine).toContain("First name");
  expect(mine).not.toContain(name);
  const owner = await page.request.get("/api/export/contacts?owner=anyone-else");
  expect((await owner.text()).trim().split(/\r?\n/)).toHaveLength(1);
});

test("duplicates are flagged on creation and merged field by field", async ({ page }) => {
  const number = phone();
  const [a, b] = [word("Orig"), word("Copy")];
  const fill = async (first: string, typed: string) => {
    await page.goto("/contacts");
    await page.getByRole("button", { name: "New contact" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("First name").fill(first);
    await dialog.getByLabel("Last name").fill("Double");
    await dialog.getByLabel("Phone").fill(typed);
    await dialog.getByRole("button", { name: "Create contact" }).click();
    return dialog;
  };
  await fill(a, number);
  await page.waitForURL(/\/contacts\/\w+/);

  const dialog = await fill(b, `+1 (${number.slice(0, 3)}) ${number.slice(3, 6)}-${number.slice(6)}`);
  await expect(dialog.getByText("already exists")).toBeVisible();
  await expect(dialog.getByRole("link", { name: `${a} Double` })).toBeVisible();
  await dialog.getByRole("button", { name: "Create anyway" }).click();
  await page.waitForURL(/\/contacts\/\w+/);
  await page.getByRole("button", { name: "Log activity" }).click();
  await submitDialog(page, "Log activity", (d) => d.getByLabel("Notes").fill("From the copy"));
  await expect(page.getByText("From the copy")).toBeVisible();

  await page.goto("/contacts/duplicates");
  await page
    .getByRole("listitem")
    .filter({ hasText: a })
    .getByRole("link", { name: "Compare and merge" })
    .click();
  await page.getByRole("radio", { name: `First name: ${b}` }).check();
  await page.getByRole("button", { name: "Merge contacts" }).click();
  await expect(page.getByRole("heading", { name: `${b} Double` })).toBeVisible();
  await expect(page.getByText("From the copy")).toBeVisible();
  await page.goto("/contacts?archived=1");
  await page.getByRole("link", { name: `${b} Double` }).click();
  await expect(page.getByText("Merged into")).toBeVisible();
});

test("another rep's duplicate is flagged without naming it", async ({ page, browser }) => {
  const number = phone();
  const secret = word("Secret");
  const other = await openAs(browser, "rep2");
  await createContact(other, secret);
  await other.getByRole("button", { name: "Edit" }).click();
  await submitDialog(other, "Save", (d) => d.getByLabel("Phone").fill(number));

  await page.goto("/contacts");
  await page.getByRole("button", { name: "New contact" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("First name").fill("Any");
  await dialog.getByLabel("Last name").fill("One");
  await dialog.getByLabel("Phone").fill(number);
  await dialog.getByRole("button", { name: "Create contact" }).click();
  await expect(dialog.getByText("Another rep already has a contact")).toBeVisible();
  await expect(dialog.getByText(secret)).toHaveCount(0);
});

test("custom fields: admin defines one, reps fill it in and filter by it", async ({ page, browser }) => {
  const label = unique("Tier");
  const admin = await openAs(browser, "admin");
  await admin.goto("/admin/fields");
  await admin.getByRole("button", { name: "New field" }).click();
  await submitDialog(admin, "Create field", async (d) => {
    await d.getByLabel("Label").fill(label);
    await d.getByLabel("Type").selectOption("select");
    await d.getByLabel("Options").fill("Gold, Silver");
  });

  const first = word("Tina");
  await createContact(page, first);
  await page.getByRole("button", { name: "Edit" }).click();
  await submitDialog(page, "Save", (d) => d.getByLabel(label).selectOption("Gold"));
  await expect(page.getByRole("region", { name: "Details" }).getByText("Gold")).toBeVisible();

  await page.goto("/contacts");
  await page.getByLabel(label).selectOption("Gold");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("1 result", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(first) })).toBeVisible();

  await admin.getByRole("button", { name: `Delete ${label}` }).click();
  await admin.getByRole("button", { name: "Delete field" }).click();
  await expect(admin.getByText("Field deleted")).toBeVisible();
  await page.goto("/admin/fields");
  await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
});
