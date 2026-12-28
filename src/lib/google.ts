import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import type { Prisma } from "@/generated/prisma/client";
import { refreshScore } from "@/lib/leads";
import { prisma } from "@/lib/prisma";

// Logs people's email and meetings with their contacts and leads. The permissions asked for can't
// read the text of an email: only addresses, subjects and dates.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const FIRST_SYNC = 7 * DAY; // how far back to go when someone connects
const OVERLAP = 60 * MINUTE; // looks back a little, in case something arrived late
const MAX_MESSAGES = 1000; // per run

const MAIL_SCOPE = "https://www.googleapis.com/auth/gmail.metadata";
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";
export const SCOPES = ["openid", "email", MAIL_SCOPE, CALENDAR_SCOPE];

/** The message is safe to show to the user. */
export class GoogleError extends Error {}

/** Tests use a stand-in for Google, and must never reach the real one. */
function url(real: string, path: string) {
  if (process.env.E2E !== "1") return real + path;
  if (!process.env.GOOGLE_TEST_URL) throw new Error("Refusing to call Google from the test server");
  return process.env.GOOGLE_TEST_URL + path;
}

export function googleClient() {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret } = process.env;
  return id && secret ? { id, secret } : null;
}

const redirectUri = () => `${process.env.BETTER_AUTH_URL || "http://localhost:3000"}/api/google/callback`;
const encryptionKey = () => {
  if (!process.env.BETTER_AUTH_SECRET) throw new Error("BETTER_AUTH_SECRET is not set");
  return process.env.BETTER_AUTH_SECRET;
};

export function consentUrl(clientId: string, state: string) {
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent", // otherwise reconnecting returns no refresh token
    state,
  });
  return url("https://accounts.google.com", `/o/oauth2/v2/auth?${query}`);
}

async function tokenRequest(params: Record<string, string>) {
  const client = googleClient();
  if (!client) throw new GoogleError("Google isn't set up. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.");
  const response = await fetch(url("https://oauth2.googleapis.com", "/token"), {
    method: "POST",
    body: new URLSearchParams({ client_id: client.id, client_secret: client.secret, ...params }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.json().catch(() => ({}));
  if (body.error === "invalid_grant") throw new GoogleError("Google access has ended. Connect again.");
  if (!response.ok) throw new Error(`Google token request failed: ${response.status} ${body.error ?? ""}`);
  return body as { access_token: string; refresh_token?: string; scope?: string; id_token?: string };
}

export async function connectGoogle(userId: string, code: string) {
  const token = await tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(),
  });
  // Google lets people untick permissions on its page.
  const granted = token.scope?.split(" ") ?? [];
  if (!token.refresh_token || !granted.includes(MAIL_SCOPE) || !granted.includes(CALENDAR_SCOPE)) {
    throw new GoogleError("Allow both email and calendar on Google's page.");
  }
  // Straight from Google over HTTPS, so its signature needs no checking.
  const claims = JSON.parse(Buffer.from(token.id_token?.split(".")[1] ?? "", "base64url").toString() || "{}");
  if (typeof claims.email !== "string") throw new GoogleError("Google didn't say which account this is.");
  const data = {
    email: claims.email.toLowerCase(),
    refreshToken: await symmetricEncrypt({ key: encryptionKey(), data: token.refresh_token }),
    problem: null,
  };
  await prisma.googleAccount.upsert({ where: { userId }, update: data, create: { ...data, userId } });
}

/** Also takes the permission back at Google, if it can be reached. */
export async function disconnectGoogle(userId: string) {
  const account = await prisma.googleAccount.findUnique({ where: { userId } });
  if (!account) return;
  await prisma.googleAccount.delete({ where: { userId } });
  try {
    const token = await symmetricDecrypt({ key: encryptionKey(), data: account.refreshToken });
    await fetch(url("https://oauth2.googleapis.com", "/revoke"), {
      method: "POST",
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    console.error("Couldn't revoke Google access:", error);
  }
}

type Entry = {
  externalId: string;
  type: "email" | "meeting";
  notes: string;
  occurredAt: Date;
  people: string[];
};

async function get(accessToken: string, address: string) {
  const response = await fetch(address, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 401 || response.status === 403) {
    const reason = (await response.text()).slice(0, 300);
    console.error(`Google refused a request: ${response.status} ${reason}`);
    throw new GoogleError(
      "Google refused the request. Connect again, and check that the Gmail and Calendar APIs are turned on.",
    );
  }
  if (!response.ok) throw new Error(`Google request failed: ${response.status}`);
  return response.json();
}

const addresses = (text: string) =>
  [...text.matchAll(/[^\s<>,;:"()]+@[^\s<>,;:"()]+/g)].map((m) => m[0].toLowerCase());

type Message = {
  id: string;
  internalDate: string;
  labelIds?: string[];
  payload?: { headers?: { name: string; value: string }[] };
};

/** Newest first, until one from before `since`. This permission doesn't allow searching by date. */
async function readMail(token: string, own: string, since: Date): Promise<Entry[]> {
  const base = url("https://gmail.googleapis.com", "/gmail/v1/users/me/messages");
  const headers = ["From", "To", "Cc", "Subject", "Message-ID"].map((h) => `&metadataHeaders=${h}`).join("");
  const entries: Entry[] = [];
  let page = "";
  for (let seen = 0; seen < MAX_MESSAGES;) {
    const list: { messages?: { id: string }[]; nextPageToken?: string } = await get(
      token,
      `${base}?maxResults=100${page && `&pageToken=${encodeURIComponent(page)}`}`,
    );
    const ids = (list.messages ?? []).map((m) => m.id);
    for (let i = 0; i < ids.length; i += 10) {
      const batch: Message[] = await Promise.all(
        ids.slice(i, i + 10).map((id) => get(token, `${base}/${id}?format=metadata${headers}`)),
      );
      for (const message of batch) {
        const occurredAt = new Date(Number(message.internalDate));
        if (occurredAt < since || message.labelIds?.some((l) => l === "DRAFT" || l === "CHAT")) continue;
        const header = (name: string) =>
          message.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? "";
        const from = addresses(header("from"));
        const sent = from.includes(own) || message.labelIds?.includes("SENT");
        entries.push({
          externalId: `mail:${header("message-id") || message.id}`,
          type: "email",
          notes: `${sent ? "Sent" : "Received"}: ${header("subject").slice(0, 500) || "(no subject)"}`,
          occurredAt,
          people: [...from, ...addresses(header("to")), ...addresses(header("cc"))],
        });
      }
      if (batch.every((m) => Number(m.internalDate) < since.getTime())) return entries;
    }
    seen += ids.length;
    if (!list.nextPageToken || !ids.length) return entries;
    page = list.nextPageToken;
  }
  console.warn(`Google sync stopped at ${MAX_MESSAGES} messages; older ones were skipped`);
  return entries;
}

type CalendarEvent = {
  iCalUID: string;
  status?: string;
  visibility?: string;
  summary?: string;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
  attendees?: { email?: string; self?: boolean; responseStatus?: string }[];
};

/** Meetings that have ended. Private ones and ones the user declined are left out. */
async function readCalendar(token: string, since: Date, now: Date): Promise<Entry[]> {
  const base = url("https://www.googleapis.com", "/calendar/v3/calendars/primary/events");
  const query = new URLSearchParams({
    timeMin: since.toISOString(),
    timeMax: now.toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
  });
  const entries: Entry[] = [];
  for (;;) {
    const list: { items?: CalendarEvent[]; nextPageToken?: string } = await get(token, `${base}?${query}`);
    for (const event of list.items ?? []) {
      const { start, end, attendees = [] } = event;
      if (!start?.dateTime || !end?.dateTime || new Date(end.dateTime) > now) continue;
      if (event.status === "cancelled" || ["private", "confidential"].includes(event.visibility ?? "")) {
        continue;
      }
      if (attendees.some((a) => a.self && a.responseStatus === "declined")) continue;
      entries.push({
        externalId: `cal:${event.iCalUID}:${new Date(start.dateTime).toISOString()}`,
        type: "meeting",
        notes: event.summary?.slice(0, 500) || "(no title)",
        occurredAt: new Date(start.dateTime),
        people: attendees.flatMap((a) => (a.email && !a.self ? [a.email.toLowerCase()] : [])),
      });
    }
    if (!list.nextPageToken) return entries;
    query.set("pageToken", list.nextPageToken);
  }
}

type SyncUser = { id: string; role: string | null };

/**
 * Logs what involves a contact or open lead the user can see. Two colleagues on one email or
 * meeting give one entry, not two.
 */
async function logEntries(user: SyncUser, own: string, entries: Entry[]) {
  const mine = user.role === "admin" || user.role === "manager" ? {} : { ownerId: user.id };
  let logged = 0;
  for (const entry of entries) {
    const email = { in: [...new Set(entry.people)].filter((e) => e !== own).slice(0, 200) };
    if (!email.in.length) continue;
    logged += await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const [contacts, leads, existing] = await Promise.all([
        tx.contact.findMany({ where: { email, archivedAt: null, ...mine }, select: { id: true } }),
        tx.lead.findMany({
          where: { email, archivedAt: null, convertedAt: null, ...mine },
          select: { id: true },
        }),
        tx.activity.findMany({
          where: { externalId: entry.externalId },
          select: { contactId: true, leadId: true },
        }),
      ]);
      const links = [
        ...contacts
          .filter((c) => !existing.some((a) => a.contactId === c.id))
          .map((c) => ({ contactId: c.id, leadId: null })),
        ...leads
          .filter((l) => !existing.some((a) => a.leadId === l.id))
          .map((l) => ({ contactId: null, leadId: l.id })),
      ];
      const { type, notes, occurredAt, externalId } = entry;
      for (const link of links) {
        await tx.activity.create({
          data: { type, notes, occurredAt, externalId, ownerId: user.id, ...link },
        });
        if (link.leadId) await refreshScore(tx, link.leadId);
      }
      return links.length;
    });
  }
  return logged;
}

const globalForGoogle = globalThis as unknown as {
  googleTimer?: NodeJS.Timeout;
  googleRuns?: Map<string, Promise<number>>;
};

/** Returns how many entries were logged. A second call while one is running waits for that one. */
export function syncGoogle(userId: string): Promise<number> {
  const runs = (globalForGoogle.googleRuns ??= new Map());
  const running = runs.get(userId);
  if (running) return running;
  const run = syncNow(userId).finally(() => runs.delete(userId));
  runs.set(userId, run);
  return run;
}

async function syncNow(userId: string) {
  const account = await prisma.googleAccount.findUnique({
    where: { userId },
    include: { user: { select: { id: true, role: true, banned: true } } },
  });
  if (!account || account.user.banned) return 0;
  const now = new Date();
  const since = new Date(
    account.syncedAt ? account.syncedAt.getTime() - OVERLAP : now.getTime() - FIRST_SYNC,
  );
  // updateMany, because the account can be disconnected meanwhile.
  const save = (data: Prisma.GoogleAccountUpdateManyMutationInput) =>
    prisma.googleAccount.updateMany({ where: { userId }, data });
  try {
    const refreshToken = await symmetricDecrypt({ key: encryptionKey(), data: account.refreshToken });
    const { access_token } = await tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });
    const [mail, meetings] = await Promise.all([
      readMail(access_token, account.email, since),
      readCalendar(access_token, since, now),
    ]);
    const logged = await logEntries(account.user, account.email, [...mail, ...meetings]);
    await save({ syncedAt: now, problem: null });
    return logged;
  } catch (error) {
    const known = error instanceof GoogleError;
    if (!known) console.error("GOOGLE SYNC FAILED:", error);
    const problem = known ? error.message : "Google couldn't be reached. It will be tried again.";
    await save({ problem });
    throw new GoogleError(problem);
  }
}

/** Started once per server by src/instrumentation.ts. */
export function scheduleGoogleSync() {
  if (globalForGoogle.googleTimer || !googleClient()) return;
  const run = async () => {
    const accounts = await prisma.googleAccount.findMany({ select: { userId: true } });
    // One failing account is recorded on that account, and mustn't stop the others.
    for (const { userId } of accounts) await syncGoogle(userId).catch(() => {});
  };
  const safely = () => void run().catch((error) => console.error("GOOGLE SYNC FAILED:", error));
  globalForGoogle.googleTimer = setInterval(safely, 15 * MINUTE);
  globalForGoogle.googleTimer.unref();
  safely();
}
