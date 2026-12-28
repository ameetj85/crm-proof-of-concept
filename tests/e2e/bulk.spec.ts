import { expect, test, type Page } from "@playwright/test";
import {
  createCompany,
  createContact,
  openAs,
  stateFile,
  submitDialog,
  swapIdInActions,
  unique,
} from "./helpers";

test.use({ storageState: stateFile("manager") });

const word = (label: string) => unique(label).replace(" ", "");

async function importRows(page: Page, list: string, csv: string) {
  await page.goto(`/${list}`);
  await page.getByRole("button", { name: "Import CSV" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("CSV file")
    .setInputFiles({ name: "data.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog.getByRole("status")).toContainText("imported");
  await dialog.getByRole("button", { name: "Close" }).click();
}

test("everything a filter matches is reassigned, across pages, in one go", async ({ page, browser }) => {
  const last = word("Leaver");
  const rows = Array.from({ length: 30 }, (_, i) => `P${i},${last},p${i}.${last}@x.example,rep@crm.local`);
  await importRows(page, "leads", ["First name,Last name,Email,Owner email", ...rows].join("\n"));

  await page.goto(`/leads?q=${last}`);
  await expect(page.getByText("30 results")).toBeVisible();
  const bar = page.getByRole("region", { name: "Selected rows" });
  await page.getByRole("checkbox", { name: `Select P29 ${last}`, exact: true }).click();
  await expect(bar.getByRole("status")).toHaveText("1 selected");
  await page.getByRole("checkbox", { name: "Select every row on this page" }).click();
  await expect(bar.getByRole("status")).toHaveText("25 selected");
  await bar.getByRole("button", { name: "Select all 30" }).click();
  await expect(bar.getByRole("status")).toHaveText("30 selected");
  await bar.getByRole("button", { name: "Reassign" }).click();
  await expect(page.getByRole("dialog", { name: "Reassign 30 leads" })).toBeVisible();
  await submitDialog(page, "Reassign", (d) =>
    d.getByLabel("New owner").selectOption({ label: "Sam Seller" }),
  );
  await expect(page.getByText("Reassigned 30 leads")).toBeVisible();
  await expect(bar).toHaveCount(0);

  // One notification for the lot, not thirty.
  const rep2 = await openAs(browser, "rep2");
  const { items } = await (await rep2.request.get("/api/notifications")).json();
  const messages = items.map((n: { message: string }) => n.message);
  expect(messages).toContain("Morgan Manager assigned you 30 leads");
  expect(messages.join()).not.toContain(last);

  // A rep archives them, and emptying the last page goes back to one that exists.
  await rep2.goto(`/leads?q=${last}&page=2`);
  await rep2.getByRole("checkbox", { name: "Select every row on this page" }).click();
  await expect(rep2.getByRole("button", { name: "Reassign" })).toHaveCount(0);
  await rep2.getByRole("button", { name: "Archive", exact: true }).click();
  await rep2.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click();
  await expect(rep2.getByText("Archived 5 leads")).toBeVisible();
  await expect(rep2.getByText("25 results")).toBeVisible();
  await expect(rep2.getByRole("link", { name: last }).first()).toBeVisible();

  await rep2.goto(`/leads?q=${last}&archived=1`);
  await rep2.getByRole("checkbox", { name: "Select every row on this page" }).click();
  await rep2.getByRole("button", { name: "Restore", exact: true }).click();
  await rep2.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click();
  await expect(rep2.getByText("Restored 5 leads")).toBeVisible();
});

test("tags are added and taken off without touching the others", async ({ page }) => {
  const last = word("Tagged");
  const [old, fresh] = [word("old").toLowerCase(), word("fresh").toLowerCase()];
  await importRows(
    page,
    "contacts",
    `First name,Last name,Tags\nAnn,${last},"keep,${old}"\nBob,${last},${old}\nCy,${last},${old}`,
  );
  await page.goto(`/contacts?q=${last}`);
  await page.getByRole("checkbox", { name: `Select Ann ${last}` }).click();
  await page.getByRole("checkbox", { name: `Select Bob ${last}` }).click();
  await page.getByRole("button", { name: "Edit tags" }).click();
  await submitDialog(page, "Update tags", async (d) => {
    await d.getByLabel("Tags to add").fill(fresh.toUpperCase());
    await d.getByLabel("Tags to remove").fill(old);
  });
  await expect(page.getByText("Updated the tags of 2 contacts")).toBeVisible();
  const row = (name: string) => page.getByRole("row").filter({ hasText: `${name} ${last}` });
  await expect(row("Ann")).toContainText("keep");
  await expect(row("Ann")).toContainText(fresh);
  await expect(row("Ann")).not.toContainText(old);
  await expect(row("Bob")).toContainText(fresh);
  await expect(row("Cy")).toContainText(old);
  await expect(row("Cy")).not.toContainText(fresh);
});

test("tasks can be moved to someone else together", async ({ page }) => {
  const title = unique("Follow up");
  await page.goto("/tasks");
  for (const n of [1, 2]) {
    await page.getByRole("button", { name: "New task" }).click();
    await submitDialog(page, "Create task", (d) => d.getByLabel("Title").fill(`${title} ${n}`));
  }
  await page.goto(`/tasks?q=${encodeURIComponent(title)}`);
  await page.getByRole("checkbox", { name: "Select every row on this page" }).click();
  await page.getByRole("button", { name: "Reassign" }).click();
  await submitDialog(page, "Reassign", (d) => d.getByLabel("New owner").selectOption({ label: "Riley Rep" }));
  await expect(page.getByText("Reassigned 2 tasks")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: title }).getByText("Riley Rep")).toHaveCount(2);
});

test("a rep can't reach other people's records, or reassign, by tampering", async ({ browser, baseURL }) => {
  const victim = await openAs(browser, "rep");
  const theirs = word("Victim");
  const theirId = await createContact(victim, theirs);

  const attacker = await openAs(browser, "rep2");
  const own = word("Mine");
  const ownId = await createContact(attacker, own);
  await attacker.goto(`/contacts?q=${own}`);
  const swap = await swapIdInActions(attacker, ownId, theirId);
  await attacker.getByRole("checkbox", { name: `Select ${own} Tester` }).click();
  await attacker.getByRole("button", { name: "Archive", exact: true }).click();
  await attacker.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click();
  await expect(attacker.getByText("None of those records can be changed.")).toBeVisible();
  expect(swap.count).toBe(1);

  // Capture a manager's real reassign request, stop it, and send it with the rep's session.
  const manager = await openAs(browser, "manager");
  await manager.goto(`/contacts?q=${own}`);
  let captured: { action: string; body: Buffer; type: string } | undefined;
  await manager.route("**/*", async (route) => {
    const headers = route.request().headers();
    if (!headers["next-action"]) return route.fallback();
    captured = {
      action: headers["next-action"],
      body: route.request().postDataBuffer()!,
      type: headers["content-type"],
    };
    await route.abort();
  });
  await manager.getByRole("checkbox", { name: `Select ${own} Tester` }).click();
  await manager.getByRole("button", { name: "Reassign" }).click();
  const dialog = manager.getByRole("dialog");
  await dialog.getByLabel("New owner").selectOption({ label: "Riley Rep" });
  await dialog.getByRole("button", { name: "Reassign" }).click();
  await expect.poll(() => captured).toBeTruthy();
  const replay = await attacker.context().request.post("/contacts", {
    headers: {
      "next-action": captured!.action,
      "content-type": captured!.type,
      origin: baseURL!,
      accept: "text/x-component",
    },
    data: captured!.body,
  });
  expect(await replay.text()).toContain("You don't have permission to do that.");
});

test("companies a rep only sees in part can't be selected or sorted by owner", async ({ page, browser }) => {
  const company = unique("Partial");
  const contact = word("Link");
  await createCompany(page, company);
  await createContact(page, contact, company);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await submitDialog(page, "Save", (d) => d.getByLabel("Owner").selectOption({ label: "Riley Rep" }));

  const rep = await openAs(browser, "rep");
  await rep.goto(`/companies?q=${encodeURIComponent(company)}&sort=owner`);
  await expect(rep.getByRole("link", { name: company })).toBeVisible();
  await expect(rep.getByRole("checkbox", { name: `Select ${company}` })).toHaveCount(0);
  await expect(rep.getByRole("columnheader", { name: "Owner" }).getByRole("link")).toHaveCount(0);
});
