import { expect, test, type Page } from "@playwright/test";
import { openAs, stateFile, submitDialog, unique } from "./helpers";

const word = (label: string) => unique(label).replace(" ", "");

async function createKey(admin: Page, name: string) {
  await admin.goto("/admin/leads");
  await admin.getByRole("button", { name: "New key" }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Create key" }).click();
  return dialog.getByLabel("Value to copy").inputValue();
}

test("the public form captures, attributes, routes and scores a lead", async ({ page, browser }) => {
  const territory = word("Region");
  const admin = await openAs(browser, "admin");
  await admin.goto("/admin/leads");
  await admin.getByRole("button", { name: "Add rule" }).click();
  await submitDialog(admin, "Add rule", async (d) => {
    await d.getByLabel("Is", { exact: true }).fill(territory.toUpperCase());
    await d.getByLabel("Assign to").selectOption({ label: "Sam Seller" });
  });

  const first = word("Ines");
  for (const message of ["First message", "Second message"]) {
    await page.goto("/forms/lead?source=newsletter");
    await page.getByLabel("First name").fill(first);
    await page.getByLabel("Last name").fill("Inbound");
    await page.getByLabel("Work email").fill(`${first}@leads.example`);
    await page.getByLabel("Number of employees").fill("300");
    await page.getByLabel("Country or region").fill(territory);
    await page.getByLabel("How can we help?").fill(message);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByRole("heading", { name: "Thank you" })).toBeVisible();
  }

  const rep = await openAs(browser, "rep2");
  await rep.goto(`/leads?q=${first}`);
  await expect(rep.getByText("1 result", { exact: true })).toBeVisible();
  await expect(rep.getByRole("cell", { name: "newsletter" })).toBeVisible();
  // Told once, though the form was sent twice.
  const inbox = await (await rep.request.get("/api/notifications")).text();
  expect(inbox.split(`New lead from newsletter: ${first} Inbound`)).toHaveLength(2);
  await rep.getByRole("link", { name: new RegExp(first) }).click();
  // 20 for company size + 2 submissions at 10 each.
  await expect(rep.getByText("40 warm")).toBeVisible();
  await expect(rep.getByText("Second message")).toBeVisible();

  const other = await openAs(browser, "rep");
  await other.goto(rep.url());
  await expect(other.getByRole("heading", { name: "Not found" })).toBeVisible();
});

test("webhook needs a key, validates input and records engagement", async ({ request, browser }) => {
  const admin = await openAs(browser, "admin");
  const name = unique("Zap");
  const headers = { authorization: `Bearer ${await createKey(admin, name)}` };
  const first = word("Hook");
  const email = `${first.toLowerCase()}@leads.example`;
  const lead = { firstName: first, lastName: "Webhook", email, companySize: 60 };

  expect((await request.post("/api/leads", { data: lead })).status()).toBe(401);
  expect((await request.post("/api/leads", { headers, data: { ...lead, email: "nope" } })).status()).toBe(
    400,
  );
  const created = await request.post("/api/leads", { headers, data: lead });
  expect(created.status()).toBe(201);
  expect((await request.post("/api/leads", { headers, data: lead })).status()).toBe(200);
  const event = await request.post("/api/leads/events", { headers, data: { email, type: "email_click" } });
  expect(event.status()).toBe(201);

  // 10 for size + 2 submissions + 1 click. The key's name is the source.
  await admin.goto(`/leads/${(await created.json()).id}`);
  await expect(admin.getByText("35 warm")).toBeVisible();
  await expect(admin.getByRole("region", { name: "Details" }).getByText(name)).toBeVisible();

  await admin.goto("/admin/leads");
  await admin.getByRole("button", { name: `Revoke ${name}` }).click();
  await admin.getByRole("button", { name: "Revoke key" }).click();
  await expect(admin.getByText("Key revoked")).toBeVisible();
  expect((await request.post("/api/leads", { headers, data: lead })).status()).toBe(401);
});

test.describe("as a rep", () => {
  test.use({ storageState: stateFile("rep") });

  test("a lead is worked, qualified and converted with its history", async ({ page }) => {
    const first = word("Lena");
    const company = unique("Leadco");
    await page.goto("/leads");
    await page.getByRole("button", { name: "New lead" }).click();
    await submitDialog(page, "Create lead", async (d) => {
      await d.getByLabel("First name").fill(first);
      await d.getByLabel("Last name").fill("Prospect");
      await d.getByLabel("Email").fill(`${first}@leads.example`);
      await d.getByLabel("Company", { exact: true }).fill(company);
    });
    await page.waitForURL(/\/leads\/\w+/);
    const leadUrl = page.url();
    await expect(page.getByRole("button", { name: "Convert to deal" })).toHaveCount(0);

    await page.getByRole("button", { name: "Log activity" }).click();
    await submitDialog(page, "Log activity", async (d) => {
      await d.getByLabel("Type").selectOption("meeting");
      await d.getByLabel("Notes").fill("Great demo");
    });
    await expect(page.getByText("20 warm")).toBeVisible();

    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await submitDialog(page, "Save", (d) => d.getByLabel("Status").selectOption("qualified"));
    await page.getByRole("button", { name: "Convert to deal" }).click();
    await submitDialog(page, "Convert", async (d) => {
      await d.getByLabel("Deal title").fill(`${company} rollout`);
      await d.getByLabel("Value (USD)").fill("9000");
    });
    await page.waitForURL(/\/deals\/\w+/);
    await expect(page.getByRole("link", { name: `${first} Prospect` })).toBeVisible();
    await expect(page.getByRole("link", { name: company })).toBeVisible();
    await expect(page.getByText("Great demo")).toBeVisible();

    await page.goto(leadUrl);
    await expect(page.getByRole("link", { name: "Open deal" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
  });
});
