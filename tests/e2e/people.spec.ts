import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createCompany, createContact, createDeal, openAs, stateFile, submitDialog, unique } from "./helpers";

test.use({ storageState: stateFile("rep") });

const region = (page: Page, name: string) => page.getByRole("region", { name });
const word = (label: string) => unique(label).replace(" ", "");

async function addFile(page: Page, name: string, content: string | Buffer) {
  await region(page, "Files").getByRole("button", { name: "Add file" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("File", { exact: true })
    .setInputFiles({ name, mimeType: "text/html", buffer: Buffer.from(content) });
  await dialog.getByRole("button", { name: "Upload" }).click();
  return dialog;
}

async function setEmail(page: Page, email: string) {
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await submitDialog(page, "Save", (d) => d.getByLabel("Email").fill(email));
}

test("files are private to the record's owner and only ever downloaded", async ({
  browser,
  page,
  baseURL,
}) => {
  const dealId = await createDeal(page, unique("Contract"));
  const name = 'Contrat été "v2".html';
  await expect(await addFile(page, name, "<script>alert(1)</script>")).toBeHidden();
  const link = region(page, "Files").getByRole("link", { name });
  const href = (await link.getAttribute("href"))!;
  const response = await page.request.get(href);
  expect(await response.text()).toBe("<script>alert(1)</script>");
  expect(response.headers()["content-type"]).toBe("application/octet-stream");
  expect(response.headers()["content-disposition"]).toMatch(/^attachment;/);
  const download = page.waitForEvent("download");
  await link.click();
  expect((await download).suggestedFilename()).toContain("Contrat été");

  const other = await openAs(browser, "rep2");
  expect((await other.request.get(href)).status()).toBe(404);
  const post = (origin: string, from: Page) =>
    from.request.post("/api/attachments", {
      headers: { origin },
      multipart: { dealId, file: { name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("x") } },
    });
  expect(await (await post(baseURL!, other)).json()).toMatchObject({ ok: false });
  expect(await (await post("https://elsewhere.example", page)).json()).toMatchObject({ ok: false });

  const tooBig = await addFile(page, "big.bin", Buffer.alloc(10 * 1024 * 1024 + 1));
  await expect(tooBig.getByRole("alert")).toContainText("10 MB");
  await tooBig.getByRole("button", { name: "Close" }).click();
  await page.reload();
  await expect(region(page, "Files").getByRole("listitem")).toHaveCount(1);
  await expect(region(page, "Files").getByRole("button", { name: /^Delete/ })).toHaveCount(0);
  await region(page, "Files")
    .getByRole("button", { name: `Archive ${name}` })
    .click();
  await expect(region(page, "Files").getByText("Archived (1)")).toBeVisible();
});

test("a company's files are hidden from a rep who only sees its basics", async ({ browser, page }) => {
  const manager = await openAs(browser, "manager");
  const company = unique("Filed");
  const id = await createCompany(manager, company);
  await expect(await addFile(manager, "terms.txt", "secret")).toBeHidden();
  const href = (await region(manager, "Files")
    .getByRole("link", { name: "terms.txt" })
    .getAttribute("href"))!;
  const first = word("Fay");
  const contactId = await createContact(manager, first, company);
  await manager.getByRole("button", { name: "Edit", exact: true }).click();
  await submitDialog(manager, "Save", (d) => d.getByLabel("Owner").selectOption({ label: "Riley Rep" }));
  await page.goto(`/contacts/${contactId}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(first);
  await page.goto(`/companies/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(company);
  await expect(page.getByText("terms.txt")).toHaveCount(0);
  expect((await page.request.get(href)).status()).toBe(404);
});

test("consent is recorded from the public form and by hand, and shows when withdrawn", async ({
  browser,
}) => {
  const visitor = await (await browser.newContext({ storageState: undefined })).newPage();
  const manager = await openAs(browser, "manager");
  const send = async (first: string, agree: boolean) => {
    await visitor.goto("/forms/lead?source=ConsentTest");
    await visitor.getByLabel("First name").fill(first);
    await visitor.getByLabel("Last name").fill("Visitor");
    await visitor.getByLabel("Work email").fill(`${first}@visitor.example`);
    await visitor.getByLabel("Company").fill("Visitors");
    if (agree) await visitor.getByLabel(/You may also contact me/).check();
    await visitor.getByRole("button", { name: "Send" }).click();
    await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
    await manager.goto(`/leads?q=${first}`);
    await manager.getByRole("link", { name: new RegExp(first) }).click();
    await manager.waitForURL(/\/leads\/\w+/);
  };
  const consent = region(manager, "Consent to contact");
  await send(word("Nora"), false);
  await expect(consent.getByText("Not recorded")).toBeVisible();
  await send(word("Yana"), true);
  await expect(consent.getByText("Given")).toBeVisible();
  await expect(consent.getByText(/Ticked the box/)).toBeVisible();
  await consent.getByRole("button", { name: "Record" }).click();
  await submitDialog(manager, "Save", async (d) => {
    await d.getByLabel("Consent").selectOption("withdrawn");
    await d.getByLabel("How do you know?").fill("Asked by phone");
  });
  await expect(manager.getByText("Do not contact")).toBeVisible();
});

test("only an admin can export or erase a person, and erasing leaves nothing behind", async ({
  browser,
  page,
}) => {
  const first = word("Gone");
  const email = `${first}@erase.example`.toLowerCase();
  const contactId = await createContact(page, first);
  await setEmail(page, email);
  await page.getByRole("button", { name: "Log activity" }).click();
  await submitDialog(page, "Log activity", (d) => d.getByLabel("Notes").fill("Private remark"));
  await expect(await addFile(page, `${first}-cv.txt`, "cv")).toBeHidden();
  await page.goto("/admin/privacy");
  await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
  expect((await page.request.get(`/api/privacy?email=${email}`)).status()).toBe(404);

  const manager = await openAs(browser, "manager");
  await manager.goto("/admin/privacy");
  await expect(manager.getByRole("heading", { name: "Not found" })).toBeVisible();

  const admin = await openAs(browser, "admin");
  await admin.goto("/admin/privacy");
  await admin.getByLabel("Email address").fill(email);
  await admin.getByRole("button", { name: "Find" }).click();
  await expect(admin.getByRole("link", { name: `${first} Tester` })).toBeVisible();
  const download = admin.waitForEvent("download");
  await admin.getByRole("link", { name: "Export their data" }).click();
  const data = JSON.parse(readFileSync((await (await download).path())!, "utf8"));
  expect(data.contacts[0].email).toBe(email);
  expect(data.activities[0].notes).toBe("Private remark");
  expect(data.files[0].name).toBe(`${first}-cv.txt`);

  await admin.getByRole("button", { name: "Erase this person" }).click();
  await admin.getByRole("alertdialog").getByRole("button", { name: "Erase" }).click();
  await expect(admin.getByText("Erased.")).toBeVisible();
  await page.goto(`/contacts/${contactId}`);
  await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
  await admin.goto(`/admin/audit?q=${first}`);
  await expect(admin.getByRole("cell", { name: new RegExp(first) })).toHaveCount(0);
});

test("Gmail and Calendar entries are logged once, for the user's own people only", async ({
  browser,
  request,
}) => {
  const GOOGLE = "http://127.0.0.1:3225";
  const page = await openAs(browser, "rep2");
  const rep = await openAs(browser, "rep");
  const [mine, theirs] = [word("Mia"), word("Theo")];
  const myEmail = `${mine}@sync.example`.toLowerCase();
  const theirEmail = `${theirs}@sync.example`.toLowerCase();
  const contactUrl = `/contacts/${await createContact(page, mine)}`;
  await setEmail(page, myEmail);
  const otherUrl = `/contacts/${await createContact(rep, theirs)}`;
  await setEmail(rep, theirEmail);

  const hour = 3_600_000;
  const now = Date.now();
  const mail = (
    id: string,
    hoursAgo: number,
    from: string,
    to: string,
    subject: string,
    labels: string[] = [],
  ) => ({
    id,
    at: now - hoursAgo * hour,
    labels,
    headers: { From: from, To: to, Subject: subject, "Message-Id": `<${mine}-${id}>` },
  });
  const me = "Me <me@my-mail.example>";
  const event = (id: string, email: string, more = {}) => ({
    iCalUID: `${mine}-${id}`,
    status: "confirmed",
    summary: `Meeting ${id}`,
    start: { dateTime: new Date(now - 5 * hour).toISOString() },
    end: { dateTime: new Date(now - 4 * hour).toISOString() },
    attendees: [{ email: "me@my-mail.example", self: true, responseStatus: "accepted" }, { email }],
    ...more,
  });
  await request.post(`${GOOGLE}/seed`, {
    data: {
      mail: [
        mail("a", 2, `"Tester, ${mine}" <${myEmail.toUpperCase()}>`, me, "Question on price"),
        mail("b", 3, me, `someone@else.example, ${myEmail}`, "Our offer", ["SENT"]),
        mail("c", 3, me, myEmail, "Unfinished draft", ["DRAFT"]),
        mail("d", 3, theirEmail, me, "For a colleague's contact"),
        mail("e", 24 * 9, myEmail, me, "Ancient history"),
      ],
      events: [
        event("demo", myEmail),
        event("secret", myEmail, { visibility: "private" }),
        event("declined", myEmail, {
          attendees: [
            { email: "me@my-mail.example", self: true, responseStatus: "declined" },
            { email: myEmail },
          ],
        }),
      ],
    },
  });

  // Coming back from Google without having started here does nothing.
  await page.goto("/api/google/callback?code=good-code&state=made-up");
  const section = region(page, "Gmail and Google Calendar");
  await expect(section.getByRole("alert")).toContainText("Something went wrong");
  await section.getByRole("link", { name: "Connect Google" }).click();
  await expect(section.getByText("me@my-mail.example")).toBeVisible();

  await page.goto(contactUrl);
  await expect(page.getByText("Received: Question on price")).toBeVisible();
  await expect(page.getByText("Sent: Our offer")).toBeVisible();
  await expect(page.getByText("Meeting demo")).toBeVisible();
  for (const text of ["Unfinished draft", "Ancient history", "Meeting secret", "Meeting declined"]) {
    await expect(page.getByText(text)).toHaveCount(0);
  }
  await rep.goto(otherUrl);
  await expect(rep.getByRole("heading", { level: 1 })).toContainText(theirs);
  await expect(rep.getByText("For a colleague's contact")).toHaveCount(0);

  await page.goto("/account");
  await section.getByRole("button", { name: "Sync now" }).click();
  await expect(page.getByText("Synced. 0 new entries")).toBeVisible();

  await request.post(`${GOOGLE}/expire`);
  await section.getByRole("button", { name: "Sync now" }).click();
  await expect(section.getByRole("alert")).toContainText("Connect again");
  await section.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Disconnect" }).click();
  await expect(section.getByRole("link", { name: "Connect Google" })).toBeVisible();
  await page.goto(contactUrl);
  await expect(page.getByText("Sent: Our offer")).toHaveCount(1);
});
