import { expect, test } from "@playwright/test";
import {
  openAs,
  createCompany,
  createContact,
  createDeal,
  stateFile,
  submitDialog,
  swapIdInActions,
  unique,
} from "./helpers";

test.describe("reps can't reach each other's records", () => {
  test("by URL or in lists", async ({ browser }) => {
    const owner = await (await browser.newContext({ storageState: stateFile("rep") })).newPage();
    const name = unique("Private");
    const company = await createCompany(owner, name);
    const contact = await createContact(owner, name.replace(" ", ""));
    const deal = await createDeal(owner, name);

    const other = await (await browser.newContext({ storageState: stateFile("rep2") })).newPage();
    for (const path of [`/companies/${company}`, `/contacts/${contact}`, `/deals/${deal}`]) {
      await other.goto(path);
      await expect(other.getByRole("heading", { name: "Not found" })).toBeVisible();
      await expect(other.getByText(name)).toHaveCount(0);
    }
    for (const list of ["/companies?", "/deals?view=list&"]) {
      await other.goto(`${list}q=${encodeURIComponent(name)}`);
      await expect(other.getByText("0 results")).toBeVisible();
    }
  });

  test("by tampering with Server Action requests", async ({ browser }) => {
    const owner = await (await browser.newContext({ storageState: stateFile("rep") })).newPage();
    const target = unique("Target");
    const targetDeal = await createDeal(owner, target);
    const targetContact = await createContact(owner, target.replace(" ", ""));

    const attacker = await (await browser.newContext({ storageState: stateFile("rep2") })).newPage();
    const own = unique("Own");
    const ownDeal = await createDeal(attacker, own);
    const dealSwap = await swapIdInActions(attacker, ownDeal, targetDeal);
    await attacker.goto(`/deals?q=${encodeURIComponent(own)}`);
    await attacker.getByLabel(`Stage for ${own}`).selectOption({ label: "Closed Lost" });
    await expect(attacker.getByText("Deal not found.")).toBeVisible();
    expect(dealSwap.count).toBe(1);

    const ownContact = await createContact(attacker, own.replace(" ", ""));
    const contactSwap = await swapIdInActions(attacker, ownContact, targetContact);
    await attacker.getByRole("button", { name: "Archive" }).click();
    await expect(attacker.getByText("Contact not found.")).toBeVisible();
    expect(contactSwap.count).toBe(1);

    await owner.goto(`/deals/${targetDeal}`);
    await expect(owner.getByText("Qualified", { exact: true }).first()).toBeVisible();
    await owner.goto(`/contacts/${targetContact}`);
    await expect(owner.getByRole("heading", { level: 1 })).toContainText("Tester");
  });
});

test("reps archive but can't delete, even by replaying a manager's delete request", async ({
  browser,
  baseURL,
}) => {
  const rep = await openAs(browser, "rep");
  const manager = await openAs(browser, "manager");
  const name = unique("Keep");
  const taskTitle = unique("Keep task");
  const id = await createDeal(rep, name);
  await rep.getByRole("button", { name: "New task" }).click();
  await submitDialog(rep, "Create task", (d) => d.getByLabel("Title").fill(taskTitle));
  await rep.getByRole("button", { name: "Log activity" }).click();
  await submitDialog(rep, "Log activity", (d) => d.getByLabel("Notes").fill("Keep this note"));
  await expect(rep.getByText("Keep this note")).toBeVisible();
  await expect(rep.getByRole("button", { name: /delete/i })).toHaveCount(0);

  // Capture the manager's real request, stop it, and send it with the rep's session.
  await manager.goto(`/deals/${id}`);
  let captured: { action: string; body: string; type: string } | undefined;
  await manager.route("**/*", async (route) => {
    const request = route.request();
    const headers = request.headers();
    if (!headers["next-action"]) return route.fallback();
    captured = { action: headers["next-action"], body: request.postData()!, type: headers["content-type"] };
    await route.abort();
  });
  await manager.getByRole("button", { name: "Delete", exact: true }).click();
  await manager.getByRole("button", { name: "Delete deal" }).click();
  await expect.poll(() => captured).toBeTruthy();
  const replay = await rep.context().request.post(`/deals/${id}`, {
    headers: {
      "next-action": captured!.action,
      "content-type": captured!.type,
      origin: baseURL!,
      accept: "text/x-component",
    },
    data: captured!.body,
  });
  expect(await replay.text()).toContain("You don't have permission to do that.");
  await rep.reload();
  await expect(rep.getByRole("heading", { name })).toBeVisible();

  await rep.getByRole("button", { name: "Archive note" }).click();
  await expect(rep.getByText("Archived (1)")).toBeVisible();
  await rep.getByRole("button", { name: `Archive ${taskTitle}` }).click();
  await expect(rep.getByText(taskTitle)).toHaveCount(0);
  await rep.goto("/tasks?status=archived");
  await expect(rep.getByText(taskTitle)).toBeVisible();

  // The same delete goes through for the manager.
  await manager.unrouteAll();
  await manager.goto(`/deals/${id}`);
  await manager.getByRole("button", { name: "Delete", exact: true }).click();
  await manager.getByRole("button", { name: "Delete deal" }).click();
  await manager.waitForURL(/\/deals$/);
});

test("a rep gets read-only basics of a company they have a contact at", async ({ browser }) => {
  const manager = await (await browser.newContext({ storageState: stateFile("manager") })).newPage();
  const company = unique("Shared");
  const secret = unique("Secret").replace(" ", "");
  const visible = unique("Visible").replace(" ", "");
  const companyId = await createCompany(manager, company);
  await createContact(manager, secret, company);
  await createContact(manager, visible, company);
  await manager.getByRole("button", { name: "Edit" }).click();
  await submitDialog(manager, "Save", async (d) => {
    await d.getByLabel("Owner").selectOption({ label: "Riley Rep" });
  });

  const rep = await (await browser.newContext({ storageState: stateFile("rep") })).newPage();
  await rep.goto(`/companies/${companyId}`);
  await expect(rep.getByRole("heading", { name: company })).toBeVisible();
  await expect(rep.getByText("Read-only")).toBeVisible();
  await expect(rep.getByRole("link", { name: visible })).toBeVisible();
  await expect(rep.getByText(secret)).toHaveCount(0);
  await expect(rep.getByRole("button", { name: "Edit" })).toHaveCount(0);

  // Editing is refused on the server too, not just hidden.
  const own = await createCompany(rep, unique("Mine"));
  await swapIdInActions(rep, own, companyId);
  await rep.getByRole("button", { name: "Archive" }).click();
  await expect(rep.getByText("Company not found.")).toBeVisible();
});

test("managers see and reassign team records but have no admin access", async ({ browser }) => {
  const rep = await (await browser.newContext({ storageState: stateFile("rep") })).newPage();
  const title = unique("Reassign");
  const id = await createDeal(rep, title);
  await rep.getByRole("button", { name: "Edit" }).click();
  await expect(rep.getByRole("dialog").getByLabel("Owner")).toHaveCount(0);

  const context = await browser.newContext({ storageState: stateFile("manager") });
  const manager = await context.newPage();
  await manager.goto(`/deals/${id}`);
  await manager.getByRole("button", { name: "Edit" }).click();
  await submitDialog(manager, "Save", async (d) => {
    await d.getByLabel("Owner").selectOption({ label: "Sam Seller" });
  });
  await expect(manager.getByRole("region", { name: "Details" }).getByText("Sam Seller")).toBeVisible();
  await rep.goto(`/deals/${id}`);
  await expect(rep.getByRole("heading", { name: "Not found" })).toBeVisible();

  for (const path of ["/admin/users", "/admin/pipeline", "/admin/audit"]) {
    await manager.goto(path);
    await expect(manager.getByRole("heading", { name: "Not found" })).toBeVisible();
  }
});

for (const account of ["rep", "manager"] as const) {
  test(`${account} can't call the admin API directly`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ storageState: stateFile(account) });
    const session = await (await context.request.get("/api/auth/get-session")).json();
    const headers = { origin: baseURL! };
    const setRole = await context.request.post("/api/auth/admin/set-role", {
      headers,
      data: { userId: session.user.id, role: "admin" },
    });
    expect(setRole.ok()).toBe(false);
    const list = await context.request.get("/api/auth/admin/list-users");
    expect(list.status()).toBe(403);
    const after = await (await context.request.get("/api/auth/get-session")).json();
    expect(after.user.role).toBe(account);
  });
}
