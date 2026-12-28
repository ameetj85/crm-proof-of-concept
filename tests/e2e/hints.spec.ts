import { expect, test, type Page } from "@playwright/test";
import { createContact, createDeal, stateFile, submitDialog, unique } from "./helpers";

test.use({ storageState: stateFile("admin") });

/** Every visible button, button-like link, drop-down and menu link that has no hint. */
async function withoutHint(page: Page) {
  await expect(page.locator("[data-hint]").first()).toBeVisible();
  return page
    .locator('button, select, summary, [role="checkbox"], a[data-slot="button"], nav a, input[type="search"]')
    .evaluateAll((all) =>
      all
        .filter((el) => el.checkVisibility() && !el.closest("[data-hint], [data-sonner-toaster]"))
        // Drop-downs inside a form dialog have a visible label and note instead.
        .filter((el) => !(el.matches("select") && el.closest('[role="dialog"]')))
        // So does a tick box inside a form.
        .filter((el) => !(el.closest("form") && el.parentElement?.querySelector("label")))
        .map((el) => el.outerHTML.slice(0, 150)),
    );
}

const PAGES = [
  "/dashboard",
  "/leads",
  "/contacts",
  "/contacts/duplicates",
  "/companies",
  "/deals",
  "/deals?view=list",
  "/onboarding",
  "/products",
  "/tasks",
  "/reports",
  "/admin/users",
  "/admin/pipeline",
  "/admin/fields",
  "/admin/leads",
  "/admin/audit",
  "/admin/backups",
  "/admin/privacy?email=nobody@example.com",
  "/account",
  "/search?q=a",
  "/tasks?q=a&sort=title",
];

test("every control on every page has a hint", async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    expect(await withoutHint(page), path).toEqual([]);
  }
  await page.goto("/admin/pipeline");
  await page
    .getByRole("link", { name: /^Playbook for/ })
    .first()
    .click();
  await expect(page.getByRole("button", { name: "Add step" })).toBeVisible();
  expect(await withoutHint(page), "playbook").toEqual([]);
});

test("record pages and their dialogs have hints", async ({ page }) => {
  await createContact(page, unique("Hint"));
  expect(await withoutHint(page), "contact").toEqual([]);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await withoutHint(page), "edit dialog").toEqual([]);
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(await withoutHint(page), "delete dialog").toEqual([]);

  await createDeal(page, unique("Hint deal"));
  expect(await withoutHint(page), "deal").toEqual([]);
  await page.getByRole("button", { name: "New quote" }).click();
  expect(await withoutHint(page), "quote dialog").toEqual([]);
  await submitDialog(page, "Create quote", async (d) => {
    await d.getByLabel("Description, line 1").fill("Item");
    await d.getByLabel("Price, line 1").fill("5");
  });
  await page.waitForURL(/\/quotes\/\w+/);
  await expect(page.getByRole("article")).toBeVisible();
  expect(await withoutHint(page), "quote").toEqual([]);
});

test("hints show on hover and keyboard focus, but not when a dialog closes", async ({ page }) => {
  await page.goto("/contacts");
  const button = page.getByRole("button", { name: "New contact" });
  const hint = page.getByRole("tooltip");
  await button.hover();
  await expect(hint).toHaveText("Add a person by hand");

  await button.click();
  await page.getByLabel("First name").pressSequentially("Ada");
  await expect(hint).toBeHidden();
  await page.mouse.move(0, 0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(button).toBeFocused();
  await expect(hint).toBeHidden();

  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  await expect(hint).toHaveCount(1); // the previous button's hint fades out first
  await expect(hint).toHaveText("Add a person by hand");
});

test("a control that can't be used says why", async ({ page }) => {
  await page.goto("/admin/users");
  await page
    .locator("span[data-hint]")
    .filter({ has: page.locator("select:disabled") })
    .hover();
  await expect(page.getByRole("tooltip")).toHaveText("You can't change your own role. Ask another admin");
});

test("the sign-in pages have hints", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: undefined })).newPage();
  for (const path of ["/login", "/forgot-password", "/two-factor", "/forms/lead"]) {
    await page.goto(path);
    expect(await withoutHint(page), path).toEqual([]);
  }
});
