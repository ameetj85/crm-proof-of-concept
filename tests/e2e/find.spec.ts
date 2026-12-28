import { execFileSync } from "node:child_process";
import { expect, test, type Browser } from "@playwright/test";
import {
  acceptInvite,
  createCompany,
  createContact,
  createDeal,
  invite,
  openAs,
  stateFile,
  submitDialog,
  unique,
} from "./helpers";

test.use({ storageState: stateFile("rep") });

/** Someone nobody else's tests assign things to. */
async function newRep(browser: Browser, name: string) {
  const email = `${name.toLowerCase().replace(/\W+/g, "-")}@crm.local`;
  const link = await invite(await openAs(browser, "admin"), email);
  const page = await (await browser.newContext({ storageState: undefined })).newPage();
  await acceptInvite(page, link, name);
  return { page, email };
}

test("one box finds leads, contacts, companies and deals, but only your own", async ({ page, browser }) => {
  const word = unique("Zephyr").replace(" ", "");
  await createCompany(page, `${word} Ltd`);
  await createContact(page, word);
  await createDeal(page, `${word} rollout`);
  await page.goto("/leads");
  await page.getByRole("button", { name: "New lead" }).click();
  await submitDialog(page, "Create lead", async (d) => {
    await d.getByLabel("First name").fill(word);
    await d.getByLabel("Last name").fill("Enquiry");
  });
  await page.waitForURL(/\/leads\/\w+/);

  await page.keyboard.press("Control+k");
  await expect(page.getByLabel("Find anything")).toBeFocused();
  await page.keyboard.type(word.toLowerCase());
  await page.keyboard.press("Enter");
  for (const [group, name] of [
    ["Leads", `${word} Enquiry`],
    ["Contacts", `${word} Tester`],
    ["Companies", `${word} Ltd`],
    ["Deals", `${word} rollout`],
  ]) {
    await expect(page.getByRole("region", { name: group }).getByRole("link", { name })).toBeVisible();
  }
  await page.getByRole("link", { name: `${word} Ltd` }).click();
  await expect(page.getByRole("heading", { name: `${word} Ltd` })).toBeVisible();

  const other = await openAs(browser, "rep2");
  await other.goto(`/search?q=${word}`);
  await expect(other.getByText(/Nothing found/)).toBeVisible();
  await expect(other.getByRole("link", { name: word })).toHaveCount(0);
});

test("results appear while typing, with where each was found", async ({ page, browser }) => {
  const word = unique("Quill").replace(" ", "");
  await createCompany(page, `${word} Ltd`);
  await createDeal(page, `${word} (50% off)`);
  await createContact(page, word);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await submitDialog(page, "Save", (d) => d.getByLabel("Email").fill(`hello@${word}-mail.example`));

  await page.goto("/dashboard");
  const box = page.getByRole("combobox", { name: "Find anything" });
  const options = page.getByRole("listbox", { name: "Matches" }).getByRole("option");
  await box.pressSequentially(word.toLowerCase());
  await expect(options).toHaveText([/Tester.*Contacts$/, /Ltd.*Companies$/, /50% off.*Deals$/]);
  await box.pressSequentially(" ltd");
  await expect(options).toHaveText([/Ltd.*Companies$/]);
  // Matched by something other than the name, so it says what.
  await box.fill(`hello@${word}`);
  await expect(options).toHaveText([new RegExp(`Tester.*hello@${word.toLowerCase()}-mail.*Contacts$`)]);
  await box.fill("(50% [");
  await expect(page.getByText("Nothing found", { exact: true })).toBeVisible();

  await box.fill(word);
  await expect(options).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(options).toHaveCount(0);
  await expect(box).toHaveValue(word);
  await page.keyboard.press("ArrowDown"); // reopens
  await expect(options).toHaveCount(3);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: `${word} Ltd` })).toBeVisible();
  await expect(box).toHaveValue("");

  await box.fill(word);
  await options.filter({ hasText: "Deals" }).click();
  await expect(page.getByRole("heading", { name: `${word} (50% off)` })).toBeVisible();

  const other = await openAs(browser, "rep2");
  await other.goto("/dashboard");
  await other.getByRole("combobox", { name: "Find anything" }).fill(word);
  await expect(other.getByText("Nothing found", { exact: true })).toBeVisible();
  const anonymous = await browser.newContext({ storageState: undefined });
  const reply = await anonymous.request.get(`/api/search?q=${word}`, { maxRedirects: 0 });
  expect(reply.status()).toBe(307);
});

test("being assigned a task or deal shows under the bell", async ({ browser, page }) => {
  const name = unique("Nadia New");
  const { page: rep } = await newRep(browser, name);
  await expect(rep.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  // What you give yourself isn't news.
  await createDeal(rep, unique("Own deal"));

  const manager = await openAs(browser, "manager");
  const task = unique("Call them");
  await manager.goto("/tasks");
  await manager.getByRole("button", { name: "New task" }).click();
  await submitDialog(manager, "Create task", async (d) => {
    await d.getByLabel("Title").fill(task);
    await d.getByLabel("Owner").selectOption({ label: name });
  });
  const deal = unique("Handed over");
  await createDeal(manager, deal);
  for (let i = 0; i < 2; i++) {
    // The second save changes nothing, so it must not notify again.
    await manager.getByRole("button", { name: "Edit", exact: true }).click();
    await submitDialog(manager, "Save", (d) => d.getByLabel("Owner").selectOption({ label: name }));
  }

  await rep.reload();
  await rep.getByRole("button", { name: "Notifications, 2 unread" }).click();
  await rep.getByRole("menuitem", { name: `Morgan Manager assigned you the deal "${deal}"` }).click();
  await expect(rep.getByRole("heading", { name: deal })).toBeVisible();
  await rep.getByRole("button", { name: "Notifications, 1 unread" }).click();
  await expect(rep.getByRole("menuitem", { name: new RegExp(task) })).toBeVisible();
  await rep.getByRole("menuitem", { name: "Mark all as read" }).click();
  await expect(rep.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();

  // Nobody else sees them, and signed-out visitors get nothing.
  const others = await (await page.request.get("/api/notifications")).text();
  expect(others).not.toContain(deal);
  const anonymous = await browser.newContext({ storageState: undefined });
  const reply = await anonymous.request.get("/api/notifications", { maxRedirects: 0 });
  expect(reply.status()).toBe(307);
});

test("due and overdue tasks are emailed once a day, unless turned off", async ({ browser, request }) => {
  const [one, two] = [await newRep(browser, unique("Remy On")), await newRep(browser, unique("Remy Off"))];
  const day = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  for (const { page } of [one, two]) {
    await page.goto("/tasks");
    for (const [title, due] of [
      ["Late <b>quote</b>", day(-3)],
      ["Ring back", day(0)],
      ["Next week", day(7)],
    ]) {
      await page.getByRole("button", { name: "New task" }).click();
      await submitDialog(page, "Create task", async (d) => {
        await d.getByLabel("Title").fill(title);
        await d.getByLabel("Due date").fill(due);
      });
      await expect(page.getByText(title, { exact: true })).toBeVisible();
    }
  }
  await two.page.goto("/account");
  await two.page.getByRole("checkbox", { name: "Daily task email" }).click();
  await expect(two.page.getByText("Task emails turned off")).toBeVisible();

  const remind = () =>
    execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "prisma/remind.ts"], {
      env: {
        ...process.env,
        DATABASE_URL: "file:./test.db",
        BETTER_AUTH_URL: "http://localhost:3100",
        E2E: "1",
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: "3025",
        SMTP_SECURE: "false",
        SMTP_USER: "test",
        SMTP_PASS: "test",
        EMAIL_FROM: "crm@crm.local",
      },
      stdio: "pipe",
    }).toString();
  expect(remind()).toMatch(/Sent \d+ task reminder/);
  remind();

  const mail = async (to: string) => (await request.get(`http://127.0.0.1:3125/?to=${to}`)).json();
  const received = (await mail(one.email)).filter((m: { subject: string }) => /tasks/.test(m.subject));
  expect(received).toHaveLength(1);
  expect(received[0].subject).toBe("Your tasks: 1 due today, 1 overdue");
  expect(received[0].text).toContain("Ring back");
  expect(received[0].text).not.toContain("Next week");
  expect(received[0].html).toContain("http://localhost:3100/tasks");
  expect(received[0].html).not.toContain("<b>quote");
  expect((await mail(two.email)).filter((m: { subject: string }) => /tasks/.test(m.subject))).toEqual([]);
});
