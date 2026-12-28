import { expect, type Browser, type Locator, type Page } from "@playwright/test";

export const PASSWORD = "password123";
export const ACCOUNTS = {
  admin: "admin@crm.local",
  manager: "manager@crm.local",
  rep: "rep@crm.local",
  rep2: "rep2@crm.local",
} as const;
export type Account = keyof typeof ACCOUNTS;

export const stateFile = (account: Account) => `tests/.auth/${account}.json`;
export const unique = (label: string) => `${label} ${Math.random().toString(36).slice(2, 8)}`;

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Creates an account the only way there is: an admin's invitation link. */
export async function invite(admin: Page, email: string, role = "rep") {
  await admin.goto("/admin/users");
  await admin.getByRole("button", { name: "Invite user" }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Role").selectOption(role);
  await dialog.getByRole("button", { name: "Create invitation" }).click();
  return dialog.getByLabel("Value to copy").inputValue();
}

export async function acceptInvite(page: Page, link: string, name: string) {
  await page.goto(link);
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: /dashboard/i })).toBeVisible();
}

export async function openAs(browser: Browser, account: Account) {
  return (await browser.newContext({ storageState: stateFile(account) })).newPage();
}

export async function submitDialog(page: Page, name: string, fill: (dialog: Locator) => Promise<unknown>) {
  const dialog = page.getByRole("dialog");
  await fill(dialog);
  await dialog.getByRole("button", { name }).click();
  await expect(dialog).toBeHidden();
}

export async function createCompany(page: Page, name: string) {
  await page.goto("/companies");
  await page.getByRole("button", { name: "New company" }).click();
  await submitDialog(page, "Create company", (d) => d.getByLabel("Name").fill(name));
  await page.waitForURL(/\/companies\/\w+/);
  return page.url().split("/").pop()!;
}

export async function createContact(page: Page, firstName: string, company?: string) {
  await page.goto("/contacts");
  await page.getByRole("button", { name: "New contact" }).click();
  await submitDialog(page, "Create contact", async (d) => {
    await d.getByLabel("First name").fill(firstName);
    await d.getByLabel("Last name").fill("Tester");
    if (company) await d.getByLabel("Company").selectOption({ label: company });
  });
  await page.waitForURL(/\/contacts\/\w+/);
  return page.url().split("/").pop()!;
}

export async function createDeal(page: Page, title: string, value = 1000) {
  await page.goto("/deals");
  await page.getByRole("button", { name: "New deal" }).click();
  await submitDialog(page, "Create deal", async (d) => {
    await d.getByLabel("Title").fill(title);
    await d.getByLabel("Value (USD)").fill(String(value));
  });
  await page.waitForURL(/\/deals\/\w+/);
  return page.url().split("/").pop()!;
}

/** Rewrites an id inside outgoing Server Action requests, as an attacker would. */
export async function swapIdInActions(page: Page, from: string, to: string) {
  const swapped = { count: 0 };
  await page.route("**/*", async (route) => {
    const request = route.request();
    const body = request.postData();
    if (!request.headers()["next-action"] || !body?.includes(from)) return route.fallback();
    swapped.count++;
    await route.continue({ postData: body.replaceAll(from, to) });
  });
  return swapped;
}
