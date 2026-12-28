import { expect, test, type Page } from "@playwright/test";
import { createDeal, openAs, stateFile, submitDialog, unique } from "./helpers";

test.use({ storageState: stateFile("rep") });

const region = (page: Page, name: string) => page.getByRole("region", { name });
const word = (label: string) => unique(label).replace(" ", "");
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

test("a deal can't be lost without a reason, on the board or in the form", async ({ page }) => {
  const title = unique("Lost");
  const id = await createDeal(page, title, 700);
  await page.goto(`/deals?q=${encodeURIComponent(title)}`);
  const stage = page.getByLabel(`Stage for ${title}`);
  const before = await stage.inputValue();
  await stage.selectOption({ label: "Closed Lost" });
  const dialog = page.getByRole("dialog", { name: `Mark ${title} as lost` });
  await dialog.getByRole("button", { name: "Mark as lost" }).click();
  await expect(dialog.getByText("Choose why the deal was lost")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(stage).toHaveValue(before);

  await stage.selectOption({ label: "Closed Lost" });
  await submitDialog(page, "Mark as lost", async (d) => {
    await d.getByLabel("Why was it lost?").selectOption("Missing feature");
    await d.getByLabel("What happened?").fill("Needed single sign-on");
  });
  await expect(page.getByText("Moved to Closed Lost")).toBeVisible();
  await page.goto(`/deals/${id}`);
  await expect(region(page, "Details").getByText("Missing feature")).toBeVisible();
  await expect(region(page, "Details").getByText("Needed single sign-on")).toBeVisible();
  await page.goto("/reports");
  await expect(
    region(page, "Why deals were lost").getByRole("row", { name: /Missing feature/ }),
  ).toBeVisible();

  // Reopening it forgets the reason, and the form asks again.
  await page.goto(`/deals/${id}`);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await submitDialog(page, "Save", async (d) => {
    await expect(d.getByLabel("Why was it lost?")).toHaveValue("Missing feature");
    await d.getByLabel("Stage").selectOption({ label: "Qualified" });
    await expect(d.getByLabel("Why was it lost?")).toHaveCount(0);
  });
  await expect(page.getByText("Missing feature")).toHaveCount(0);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Stage").selectOption({ label: "Closed Lost" });
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Choose why the deal was lost")).toBeVisible();
});

test("a deal past its close date is flagged until the date moves", async ({ page }) => {
  const title = unique("Stalled");
  const id = await createDeal(page, title, 9_000_000);
  await expect(page.getByText("Past its close date")).toHaveCount(0);
  const setDate = async (date: string) => {
    await page.goto(`/deals/${id}`);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await submitDialog(page, "Save", (d) => d.getByLabel("Expected close").fill(date));
  };
  await setDate(day(-3));
  await expect(page.getByText("Past its close date")).toBeVisible();
  await page.goto("/dashboard");
  await expect(region(page, "Deals needing attention").getByRole("link", { name: title })).toBeVisible();
  const list = `/deals?view=list&stalled=1&q=${encodeURIComponent(title)}`;
  await page.goto(list);
  await expect(page.getByText("1 result", { exact: true })).toBeVisible();
  await setDate(day(3));
  await expect(page.getByText("Past its close date")).toHaveCount(0);
  await page.goto(list);
  await expect(page.getByText("0 results")).toBeVisible();
});

test("managers set monthly targets and reps see their own", async ({ browser, page }) => {
  await page.goto("/reports");
  await expect(region(page, "Forecast by month")).toBeVisible();
  await expect(page.getByRole("button", { name: "Set target" })).toHaveCount(0);

  const manager = await openAs(browser, "manager");
  await manager.goto("/reports");
  await manager.getByRole("button", { name: "Set target" }).click();
  await submitDialog(manager, "Save", async (d) => {
    await d.getByLabel("Person").selectOption({ label: "Riley Rep" });
    await d.getByLabel("Target per month (USD)").fill("43210");
    await d.getByLabel("Number of months").fill("2");
  });
  await expect(manager.getByText("Target saved")).toBeVisible();
  await page.reload();
  await expect(region(page, "Forecast by month").getByText("$43,210")).toHaveCount(2);
  const other = await openAs(browser, "rep2");
  await other.goto("/reports");
  await expect(region(other, "Forecast by month")).toBeVisible();
  await expect(other.getByText("$43,210")).toHaveCount(0);
});

test("custom lead fields carry over to the deal, and its source is credited", async ({ browser, page }) => {
  const admin = await openAs(browser, "admin");
  const label = unique("Budget");
  await admin.goto("/admin/fields");
  for (const entity of ["lead", "deal"]) {
    await admin.getByRole("button", { name: "New field" }).click();
    await submitDialog(admin, "Create field", async (d) => {
      await d.getByLabel("On", { exact: true }).selectOption(entity);
      await d.getByLabel("Label").fill(label);
      await d.getByLabel("Type").selectOption("select");
      await d.getByLabel("Options").fill("Small, Large");
    });
  }

  const first = word("Sora");
  const source = unique("Fair");
  await page.goto("/leads");
  await page.getByRole("button", { name: "New lead" }).click();
  await submitDialog(page, "Create lead", async (d) => {
    await d.getByLabel("First name").fill(first);
    await d.getByLabel("Last name").fill("Prospect");
    await d.getByLabel("Email").fill(`${first}@leads.example`);
    await d.getByLabel("Source").fill(source);
    await d.getByLabel("Status").selectOption("qualified");
    await d.getByLabel(label).selectOption("Large");
  });
  await page.waitForURL(/\/leads\/\w+/);
  await page.getByRole("button", { name: "Convert to deal" }).click();
  await submitDialog(page, "Convert", async (d) => {
    await d.getByLabel("Deal title").fill(`${first} deal`);
    await d.getByLabel("Value (USD)").fill("1234");
  });
  await page.waitForURL(/\/deals\/\w+/);
  await expect(region(page, "Details").getByText("Large")).toBeVisible();

  await page.goto("/deals?view=list");
  await page.getByLabel(label).selectOption("Large");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("1 result", { exact: true })).toBeVisible();
  await page.goto(`/deals?q=${first}`);
  await page.getByLabel(`Stage for ${first} deal`).selectOption({ label: "Closed Won" });
  await expect(page.getByText("Moved to Closed Won")).toBeVisible();
  await page.goto("/reports");
  const row = region(page, "Lead sources").getByRole("row", { name: new RegExp(source) });
  await expect(row).toContainText("100%");
  await expect(row).toContainText("$1,234");

  await admin.reload();
  for (let left = 2; left > 0; left--) {
    await admin
      .getByRole("button", { name: `Delete ${label}` })
      .first()
      .click();
    await admin.getByRole("button", { name: "Delete field" }).click();
    await expect(admin.getByRole("button", { name: `Delete ${label}` })).toHaveCount(left - 1);
  }
});

test("a quote is written from the product list, sent, and accepted", async ({ browser, page }) => {
  const manager = await openAs(browser, "manager");
  const product = unique("Licence");
  await manager.goto("/products");
  await manager.getByRole("button", { name: "New product" }).click();
  await submitDialog(manager, "Create product", async (d) => {
    await d.getByLabel("Name").fill(product);
    await d.getByLabel("Price (USD)").fill("49.99");
  });
  await expect(manager.getByText("Product created")).toBeVisible();
  await page.goto(`/products?q=${encodeURIComponent(product)}`);
  await expect(page.getByRole("cell", { name: "$49.99" })).toBeVisible();
  await expect(page.getByRole("button", { name: /New product|Edit|Archive/ })).toHaveCount(0);

  const dealId = await createDeal(page, unique("Quoted"), 1);
  await page.getByRole("button", { name: "New quote" }).click();
  await submitDialog(page, "Create quote", async (d) => {
    await d.getByLabel("Product, line 1").selectOption({ label: `${product} ($49.99)` });
    await d.getByLabel("Quantity, line 1").fill("10");
    await d.getByLabel("Discount, line 1").fill("10");
    await d.getByRole("button", { name: "Add line" }).click();
    await d.getByLabel("Description, line 2").fill("Setup");
    await d.getByLabel("Price, line 2").fill("100");
    await expect(d.getByText("Total $549.91")).toBeVisible();
    await d.getByLabel("Notes for the customer").fill("Pay within 30 days");
  });
  await page.waitForURL(/\/quotes\/\w+/);
  const paper = page.getByRole("article", { name: "Quote document" });
  await expect(paper).toContainText("Example Seller Ltd");
  await expect(paper).toContainText("$549.91");
  await expect(paper).toContainText("Pay within 30 days");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Mark as sent" })).toBeHidden();
  await expect(page.getByRole("navigation").first()).toBeHidden();
  await expect(paper).toBeVisible();
  await page.emulateMedia({ media: "screen" });

  // The price list can change without changing the quote.
  await manager.goto(`/products?q=${encodeURIComponent(product)}`);
  await manager.getByRole("button", { name: `Edit ${product}` }).click();
  await submitDialog(manager, "Save", (d) => d.getByLabel("Price (USD)").fill("99"));
  await page.reload();
  await expect(paper).toContainText("$549.91");

  const other = await openAs(browser, "rep2");
  await other.goto(page.url());
  await expect(other.getByRole("heading", { name: "Not found" })).toBeVisible();

  await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Accepted", exact: true }).click();
  await expect(page.getByText("The deal's value now matches it")).toBeVisible();
  await page.goto(`/deals/${dealId}`);
  await expect(region(page, "Details").getByText("$550")).toBeVisible();
});

test("wide tables scroll inside their card on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/reports");
  await expect(region(page, "Forecast by month")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
