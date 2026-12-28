import { createServer } from "node:http";
import { simpleParser } from "mailparser";
import { SMTPServer } from "smtp-server";

/** Catches the app's email during tests. Read it back with GET http://localhost:3125/?to=address. */
const inbox: { to: string; from?: string; subject?: string; text?: string; html?: string | false }[] = [];

new SMTPServer({
  disabledCommands: ["STARTTLS"],
  allowInsecureAuth: true,
  onAuth: (auth, _session, done) => done(null, { user: auth.username }),
  onRcptTo: ({ address }, _session, done) =>
    done(address.startsWith("bounce-") ? new Error("No such mailbox") : null),
  onData(stream, session, done) {
    simpleParser(stream)
      .then(({ from, subject, text, html }) => {
        for (const { address } of session.envelope.rcptTo) {
          inbox.push({ to: address, from: from?.text, subject, text, html });
        }
        done();
      })
      .catch(done);
  },
}).listen(3025, "127.0.0.1");

createServer((request, response) => {
  const to = new URL(request.url ?? "/", "http://localhost").searchParams.get("to");
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(inbox.filter((m) => m.to === to)));
}).listen(3125, "127.0.0.1");
