import { expect, test } from "@playwright/test";
import { acceptInvite, invite, stateFile } from "./helpers";

test.use({ storageState: stateFile("admin") });

test("inviting someone emails them the details and a working link", async ({ page, browser, request }) => {
  const email = `mailed-${Date.now()}@crm.local`;
  const link = await invite(page, email, "manager");
  await expect(page.getByText(`Invitation emailed to ${email}`)).toBeVisible();

  const messages = await (await request.get(`http://127.0.0.1:3125/?to=${email}`)).json();
  expect(messages).toHaveLength(1);
  const [message] = messages;
  expect(message.subject).toBe("Avery Admin invited you to the CRM");
  expect(message.from).toContain("crm@crm.local");
  for (const body of [message.text, message.html]) {
    expect(body).toContain("Avery Admin");
    expect(body).toContain("manager");
    expect(body).toContain(email);
    expect(body).toContain("expires on");
    expect(body).toContain(link);
  }

  const emailed = message.html.match(/href="([^"]+)"/)[1];
  const invited = await (await browser.newContext({ storageState: undefined })).newPage();
  await acceptInvite(invited, emailed, "Mailed Person");
});

test("a failed email still leaves the admin with a working link", async ({ page, browser }) => {
  const email = `bounce-${Date.now()}@crm.local`;
  const link = await invite(page, email);
  await expect(page.getByText("The email wasn't sent. The mail server rejected the address.")).toBeVisible();
  const invited = await (await browser.newContext({ storageState: undefined })).newPage();
  await acceptInvite(invited, link, "Bounced Person");
});
