import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import Database from "better-sqlite3";
import { createContact, openAs, stateFile, submitDialog, swapIdInActions, unique } from "./helpers";

test.use({ storageState: stateFile("rep") });

const word = (label: string) => unique(label).replace(" ", "");

test("columns sort both ways, exports follow, and a filter can be saved", async ({ page, browser }) => {
  const last = word("Sorted");
  await page.goto("/contacts");
  await page.getByRole("button", { name: "Import CSV" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("CSV file").setInputFiles({
    name: "c.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `First name,Last name,Email\nAda,${last},m-${last}@x.example\nBea,${last},\nCal,${last},a-${last}@x.example`,
    ),
  });
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog.getByRole("status")).toContainText("3 imported");

  await page.goto(`/contacts?q=${last}`);
  const names = page.getByRole("cell").getByRole("link", { name: last });
  const header = (name: string) => page.getByRole("columnheader", { name });
  await expect(header("Name")).toHaveAttribute("aria-sort", "ascending");
  await expect(names).toHaveText([/Ada/, /Bea/, /Cal/]);
  await header("Name").getByRole("link").click();
  await expect(names).toHaveText([/Cal/, /Bea/, /Ada/]);
  await expect(header("Name")).toHaveAttribute("aria-sort", "descending");
  await header("Email").getByRole("link").click();
  await expect(names).toHaveText([/Cal/, /Ada/, /Bea/]); // blanks last

  // Searching again keeps the order, and the export has the same one.
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/sort=email/);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Export CSV" }).click(),
  ]);
  const csv = readFileSync(await file.path(), "utf8");
  expect([...csv.matchAll(/^(Ada|Bea|Cal),/gm)].map((m) => m[1])).toEqual(["Cal", "Ada", "Bea"]);

  const name = unique("My people");
  await page.getByRole("button", { name: "Save filter" }).click();
  await submitDialog(page, "Save", (d) => d.getByLabel("Name").fill(name));
  await page.getByRole("link", { name: "Reset" }).click();
  await expect(page).toHaveURL(/\/contacts$/);
  await page.getByRole("link", { name, exact: true }).click();
  await expect(names).toHaveText([/Cal/, /Ada/, /Bea/]);
  await expect(page.getByRole("button", { name: "Save filter" })).toHaveCount(0);

  const other = await openAs(browser, "rep2");
  await other.goto("/contacts");
  await expect(other.getByRole("heading", { name: "Contacts" })).toBeVisible();
  await expect(other.getByRole("link", { name })).toHaveCount(0);
  await page.getByRole("button", { name: `Remove saved filter ${name}` }).click();
  await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
});

test("a made-up sort in the URL is ignored", async ({ page }) => {
  for (const path of ["/leads", "/contacts", "/companies", "/deals?view=list", "/tasks"]) {
    for (const sort of ["constructor", "-password", "%27"]) {
      const response = await page.goto(`${path}${path.includes("?") ? "&" : "?"}sort=${sort}`);
      expect(response?.status(), `${path} ${sort}`).toBe(200);
      await expect(page.getByRole("button", { name: "Apply" })).toBeVisible();
    }
  }
});

test("a contact's timeline has their deals' activity, and entries can be corrected", async ({
  page,
  browser,
}) => {
  const contactId = await createContact(page, word("Tia"));
  const deal = unique("Timeline deal");
  await page.getByRole("button", { name: "New deal" }).click();
  await submitDialog(page, "Create deal", async (d) => {
    await d.getByLabel("Title").fill(deal);
    await d.getByLabel("Value (USD)").fill("100");
  });
  await page.waitForURL(/\/deals\/\w+/);
  await page.getByRole("button", { name: "Log activity" }).click();
  await submitDialog(page, "Log activity", async (d) => {
    await d.getByLabel("Type").selectOption("call");
    await d.getByLabel("When").fill("2026-03-04T15:30");
    await d.getByLabel("Notes").fill("Agreed on teh price");
  });
  const timeline = page.getByRole("region", { name: "Timeline" });
  await expect(timeline.getByText("Agreed on teh price")).toBeVisible();

  await page.goto(`/contacts/${contactId}`);
  await expect(timeline.getByText("Agreed on teh price")).toBeVisible();
  await expect(timeline.getByRole("link", { name: deal })).toBeVisible();
  await timeline.getByRole("button", { name: "Edit call" }).click();
  await submitDialog(page, "Save", async (d) => {
    await expect(d.getByLabel("When")).toHaveValue("2026-03-04T15:30");
    await d.getByLabel("Notes").fill("Agreed on the price");
  });
  await expect(timeline.getByText("Agreed on the price")).toBeVisible();
  await expect(timeline.getByText(/edited/)).toBeVisible();
  await expect(timeline.getByText(/Mar 4, 2026, 3:30/)).toBeVisible();

  // A manager's entry shows on the rep's record, but isn't the rep's to rewrite.
  const manager = await openAs(browser, "manager");
  await manager.goto(`/contacts/${contactId}`);
  await manager.getByRole("button", { name: "Log activity" }).click();
  await submitDialog(manager, "Log activity", (d) => d.getByLabel("Notes").fill("From the manager"));
  await expect(manager.getByText("From the manager")).toBeVisible();
  await page.reload();
  const theirs = timeline.getByRole("listitem").filter({ hasText: "From the manager" });
  await expect(theirs).toBeVisible();
  await expect(theirs.getByRole("button")).toHaveCount(0);
});

test("another rep's entry can't be edited by swapping ids", async ({ page, browser }) => {
  const log = async (p: typeof page, notes: string) => {
    await createContact(p, word("Log"));
    await p.getByRole("button", { name: "Log activity" }).click();
    await submitDialog(p, "Log activity", (d) => d.getByLabel("Notes").fill(notes));
    await expect(p.getByText(notes)).toBeVisible();
    const db = new Database("test.db", { readonly: true });
    const id = db.prepare("select id from Activity where notes = ?").pluck().get(notes) as string;
    db.close();
    return id;
  };
  const secret = unique("Original words");
  const theirs = await log(page, secret);
  const other = await openAs(browser, "rep2");
  const swap = await swapIdInActions(other, await log(other, unique("Mine")), theirs);
  await other.getByRole("button", { name: "Edit note" }).click();
  const dialog = other.getByRole("dialog");
  await dialog.getByLabel("Notes").fill("Rewritten");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Activity not found.")).toBeVisible();
  expect(swap.count).toBe(1);
  await page.reload();
  await expect(page.getByText(secret)).toBeVisible();
});
