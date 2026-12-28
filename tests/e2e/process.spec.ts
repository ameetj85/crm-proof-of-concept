import { expect, test } from "@playwright/test";
import { createDeal, openAs, stateFile, submitDialog, unique } from "./helpers";

test.use({ storageState: stateFile("rep") });

test("playbook blocks moving forward until done, and winning starts onboarding", async ({
  page,
  browser,
}) => {
  const title = unique("Playbook deal");
  const id = await createDeal(page, title, 7000);
  const board = `/deals?q=${encodeURIComponent(title)}`;
  const move = async (stage: string) => {
    await page.goto(board);
    await page.getByLabel(`Stage for ${title}`).selectOption({ label: stage });
  };
  await move("Negotiation");
  await expect(page.getByText("Moved to Negotiation")).toBeVisible();
  await move("Closed Won");
  await expect(
    page.getByText("Finish the Negotiation playbook first: Contract reviewed by legal."),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(`Stage for ${title}`)).toHaveValue(/.+/);

  await page.goto(`/deals/${id}`);
  await page.getByRole("checkbox", { name: "Contract reviewed by legal" }).click();
  await expect(page.getByRole("checkbox", { name: "Contract reviewed by legal" })).toBeChecked();
  await move("Closed Won");
  await expect(page.getByText("Moved to Closed Won")).toBeVisible();

  await page.goto(`/deals/${id}`);
  await page.getByRole("link", { name: "Onboarding", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: `Onboarding: ${title}` })).toBeVisible();
  await page.getByRole("checkbox", { name: "Handoff call with sales" }).click();
  await expect(page.getByRole("checkbox", { name: "Handoff call with sales" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Hand off" })).toHaveCount(0);
  const url = page.url();

  // Private until a manager hands it to the other rep, who then sees it but not the deal.
  const other = await openAs(browser, "rep2");
  await other.goto(url);
  await expect(other.getByRole("heading", { name: "Not found" })).toBeVisible();
  const manager = await openAs(browser, "manager");
  await manager.goto(url);
  await manager.getByRole("button", { name: "Hand off" }).click();
  await submitDialog(manager, "Save", (d) => d.getByLabel("Run by").selectOption({ label: "Sam Seller" }));
  await other.goto(url);
  await expect(other.getByRole("heading", { name: `Onboarding: ${title}` })).toBeVisible();
  await expect(other.getByRole("link", { name: title })).toHaveCount(0);
  await other.goto("/onboarding");
  await other.getByLabel(`Stage for ${title}`).selectOption("implementation");
  await expect(other.getByText("Moved to implementation")).toBeVisible();

  // Reopening the deal takes it off the board.
  await move("Proposal");
  await expect(page.getByText("Moved to Proposal")).toBeVisible();
  await page.goto("/onboarding");
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
});

test("message template is filled in from the deal", async ({ page }) => {
  const title = unique("Template deal");
  const id = await createDeal(page, title);
  await page.goto(`/deals?q=${encodeURIComponent(title)}`);
  await page.getByLabel(`Stage for ${title}`).selectOption({ label: "Proposal" });
  await expect(page.getByText("Moved to Proposal")).toBeVisible();
  await page.goto(`/deals/${id}`);
  const playbook = page.getByRole("region", { name: "Proposal playbook" });
  await expect(playbook.getByText(/Hi there,[\s\S]*your company[\s\S]*Riley Rep/)).toBeVisible();
});

test("reports: reps see only themselves, managers can filter by rep", async ({ page, browser }) => {
  await page.goto("/reports");
  await expect(page.getByRole("heading", { name: "My reports" })).toBeVisible();
  await expect(page.getByLabel("Team member")).toHaveCount(0);
  await expect(page.getByRole("cell", { name: "Riley Rep" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Sam Seller" })).toHaveCount(0);

  const manager = await openAs(browser, "manager");
  await manager.goto("/reports");
  await expect(manager.getByRole("cell", { name: "Riley Rep" })).toBeVisible();
  const sam = await manager
    .getByLabel("Team member")
    .locator("option", { hasText: "Sam Seller" })
    .getAttribute("value");
  await manager.getByLabel("Team member").selectOption(sam);
  await manager.getByRole("button", { name: "Apply" }).click();
  await expect(manager.getByRole("cell", { name: "Riley Rep" })).toHaveCount(0);
  await expect(manager.getByRole("cell", { name: "Sam Seller" })).toBeVisible();

  await page.goto(`/reports?owner=${sam}`);
  await expect(page.getByRole("cell", { name: "Riley Rep" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Sam Seller" })).toHaveCount(0);
});
