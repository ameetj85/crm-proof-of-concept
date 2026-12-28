import { createServer } from "node:http";

/** Stands in for Google during tests. POST /seed sets the mailbox and calendar. */
type Mail = { id: string; at: number; labels: string[]; headers: Record<string, string> };
let mailbox: { mail: Mail[]; events: unknown[] } = { mail: [], events: [] };
let revoked = false;
const PORT = 3225;
const SCOPES =
  "https://www.googleapis.com/auth/gmail.metadata https://www.googleapis.com/auth/calendar.events.readonly";

createServer(async (request, response) => {
  const { pathname, searchParams } = new URL(request.url ?? "/", `http://127.0.0.1:${PORT}`);
  let body = "";
  for await (const chunk of request) body += chunk;
  const json = (value: unknown, status = 200) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(value));
  };

  if (pathname === "/") return json({ ok: true });
  if (pathname === "/seed") {
    mailbox = JSON.parse(body);
    revoked = false;
    return json({ ok: true });
  }
  if (pathname === "/o/oauth2/v2/auth") {
    const back = new URL(searchParams.get("redirect_uri")!);
    back.searchParams.set("state", searchParams.get("state")!);
    back.searchParams.set("code", "good-code");
    response.writeHead(302, { location: back.href });
    return response.end();
  }
  if (pathname === "/token") {
    const form = new URLSearchParams(body);
    const valid = form.get("code") === "good-code" || form.get("refresh_token") === "secret-refresh-token";
    if (!valid || (revoked && form.get("grant_type") === "refresh_token")) {
      return json({ error: "invalid_grant" }, 400);
    }
    const claims = Buffer.from(JSON.stringify({ email: "Me@My-Mail.example" })).toString("base64url");
    return json({
      access_token: "access",
      refresh_token: "secret-refresh-token",
      scope: `openid ${SCOPES}`,
      id_token: `x.${claims}.x`,
    });
  }
  if (pathname === "/revoke" || pathname === "/expire") {
    revoked = true;
    return json({});
  }
  if (request.headers.authorization !== "Bearer access") return json({ error: "unauthorized" }, 401);
  if (pathname === "/calendar/v3/calendars/primary/events") return json({ items: mailbox.events });
  const newestFirst = [...mailbox.mail].sort((a, b) => b.at - a.at);
  if (pathname === "/gmail/v1/users/me/messages") {
    // The real one refuses a search with the permission the app asks for.
    if (searchParams.has("q")) return json({ error: "Metadata scope does not support 'q' parameter" }, 403);
    return json({ messages: newestFirst.map(({ id }) => ({ id })) });
  }
  const message = newestFirst.find((m) => pathname === `/gmail/v1/users/me/messages/${m.id}`);
  if (!message || searchParams.get("format") !== "metadata") return json({ error: "not found" }, 404);
  json({
    id: message.id,
    internalDate: String(message.at),
    labelIds: message.labels,
    payload: { headers: Object.entries(message.headers).map(([name, value]) => ({ name, value })) },
  });
}).listen(PORT, "127.0.0.1");
