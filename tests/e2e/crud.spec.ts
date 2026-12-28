import { expect, test } from "@playwright/test";
import { createCompany, createContact, createDeal, stateFile, submitDialog, unique } from "./helpers";

test.use({ storageState: stateFile("rep") });

test("company: create, edit, archive, restore", async ({ page }) => {
  const name = unique("Acme");
  await createCompany(page, name);

  await page.getByRole("button", { name: "Edit" }).click();
  await submitDialog(page, "Save", async (d) => {
    await d.getByLabel("Industry").fill("Robotics");
    await d.getByLabel("Tags").fill("VIP, vip, West");
  });
  const details = page.getByRole("region", { name: "Details" });
  await expect(details.getByText("Robotics")).toBeVisible();
  await expect(details.getByText("vip")).toHaveCount(1);

  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("Archived", { exact: true })).toBeVisible();
  await page.goto(`/companies?q=${encodeURIComponent(name)}`);
  await expect(page.getByText("0 results")).toBeVisible();
  await page.goto(`/companies?archived=1&q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("button", { name: "Archive" })).toBeVisible();
});

test("contact: create with company, search by full name, keep input after an error", async ({ page }) => {
  const company = unique("Globex");
  const first = unique("Dana").replace(" ", "");
  await createCompany(page, company);
  await createContact(page, first, company);
  await expect(page.getByRole("link", { name: company })).toBeVisible();

  await page.getByRole("button", { name: "Edit" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Phone").fill("555-1234");
  await dialog.getByLabel("Email").fill("not-an-email");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Enter a valid email")).toBeVisible();
  await expect(dialog.getByLabel("Phone")).toHaveValue("555-1234");
  await submitDialog(page, "Save", (d) => d.getByLabel("Email").fill("Dana@Example.com"));
  await expect(page.getByText("dana@example.com")).toBeVisible();

  await page.goto("/contacts");
  await page.getByLabel("Search").fill(`${first} Tester`);
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("1 result", { exact: true })).toBeVisible();
});

test("deal takes its contact's company, and timeline is newest first", async ({ page }) => {
  const company = unique("Initech");
  const first = unique("Lee").replace(" ", "");
  await createCompany(page, company);
  await createContact(page, first, company);
  await page.getByRole("button", { name: "New deal" }).click();
  await submitDialog(page, "Create deal", async (d) => {
    await d.getByLabel("Title").fill(unique("Deal"));
    await d.getByLabel("Value (USD)").fill("2500");
  });
  await page.waitForURL(/\/deals\/\w+/);
  await expect(page.getByRole("link", { name: company })).toBeVisible();
  await expect(page.getByText("$500 at 20%")).toBeVisible();

  const timeline = page.getByRole("region", { name: "Timeline" });
  for (const [when, notes] of [
    ["2026-02-01T10:00", "Second call"],
    ["2026-01-01T10:00", "First call"],
  ]) {
    await page.getByRole("button", { name: "Log activity" }).click();
    await submitDialog(page, "Log activity", async (d) => {
      await d.getByLabel("Type").selectOption("call");
      await d.getByLabel("When").fill(when);
      await d.getByLabel("Notes").fill(notes);
    });
    await expect(timeline.getByText(notes)).toBeVisible();
  }
  await expect(timeline.getByRole("listitem")).toHaveText([/Second call/, /First call/]);
  // The entered local time comes back unchanged after the UTC round trip.
  await expect(timeline.getByText(/Feb 1, 2026, 10:00/)).toBeVisible();
});

test("task: create, complete, find under completed", async ({ page }) => {
  const title = unique("Call back");
  await page.goto("/tasks");
  await page.getByRole("button", { name: "New task" }).click();
  await submitDialog(page, "Create task", async (d) => {
    await d.getByLabel("Title").fill(title);
    await d.getByLabel("Due date").fill("2020-01-01");
    await d.getByLabel("Priority").selectOption("high");
  });
  const row = page.getByRole("listitem").filter({ hasText: title });
  await expect(row.getByText("Overdue Jan 1, 2020")).toBeVisible();
  await page.getByRole("checkbox", { name: `Complete ${title}` }).click();
  await expect(row).toHaveCount(0);
  await page.goto("/tasks?status=done");
  await expect(page.getByText(title)).toBeVisible();
});

test("board: drag a deal and use the stage menu", async ({ page }) => {
  const title = unique("Board deal");
  await createDeal(page, title);
  await page.goto(`/deals?q=${encodeURIComponent(title)}`);
  const column = (name: string) => page.getByRole("region", { name, exact: true });
  await expect(column("Qualified").getByRole("link", { name: title })).toBeVisible();

  const from = (await page.getByRole("button", { name: `Drag ${title}` }).boundingBox())!;
  const to = (await column("Proposal").boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 100, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByText("Moved to Proposal")).toBeVisible();
  await page.reload();
  await expect(column("Proposal").getByRole("link", { name: title })).toBeVisible();

  await page.getByLabel(`Stage for ${title}`).selectOption({ label: "Closed Won" });
  await expect(page.getByText("Moved to Closed Won")).toBeVisible();
  await page.getByRole("link", { name: title }).click();
  await expect(
    page.getByRole("region", { name: "Details" }).getByText("Closed", { exact: true }),
  ).toBeVisible();
});

test("board: long names stay inside their card", async ({ page }) => {
  const company = unique("Extraordinarily Long Company Name International Holdings");
  const title = `${unique("Long")} ${"unbroken".repeat(8)}`;
  await createCompany(page, company);
  await page.goto("/deals");
  await page.getByRole("button", { name: "New deal" }).click();
  await submitDialog(page, "Create deal", async (d) => {
    await d.getByLabel("Title").fill(title);
    await d.getByLabel("Value (USD)").fill("1250000");
    await d.getByLabel("Company").selectOption({ label: company });
  });
  await page.waitForURL(/\/deals\/\w+/);
  await page.goto(`/deals?q=${encodeURIComponent(title)}`);
  const card = page.getByRole("article", { name: title });
  await expect(card).toBeVisible();
  const overflow = await card.evaluate((el) => {
    const edge = el.getBoundingClientRect().right;
    const column = el.parentElement!.getBoundingClientRect().right;
    const widest = Math.max(...[...el.querySelectorAll("*")].map((c) => c.getBoundingClientRect().right));
    return { content: widest - edge, card: edge - column };
  });
  expect(overflow.content).toBeLessThanOrEqual(0);
  expect(overflow.card).toBeLessThanOrEqual(0);
});
