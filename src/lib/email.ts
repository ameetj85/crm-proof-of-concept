import nodemailer from "nodemailer";

// No "server-only" here: lib/auth.ts imports this, and the npm scripts import that.

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

/** Reads SMTP_* and EMAIL_FROM. Null when email isn't set up. */
function smtpConfig() {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass } = process.env;
  if (!host || !user || !pass) return null;
  const isLocal = LOCAL_HOSTS.includes(host);
  if (process.env.E2E === "1" && !isLocal) {
    throw new Error("Refusing to send real email from the test server");
  }
  const secure = process.env.SMTP_SECURE === "true";
  return {
    host,
    port: Number(process.env.SMTP_PORT) || (secure ? 465 : 587),
    secure,
    // On port 587 the connection starts unencrypted. Never send the password unless it's upgraded.
    requireTLS: !secure && !isLocal,
    // Google displays app passwords in groups of four, but the spaces aren't part of them.
    auth: { user, pass: host.endsWith("gmail.com") ? pass.replace(/\s/g, "") : pass },
    // The admin is waiting on the result, so give up well before nodemailer's defaults (minutes).
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  };
}

type Message = { to: string; subject: string; text: string; html: string };
export type EmailResult = { sent: true } | { sent: false; reason: string; badAddress?: true };

/** Never throws for delivery problems: callers decide what to do when an email can't be sent. */
export async function sendEmail(message: Message): Promise<EmailResult> {
  const config = smtpConfig();
  if (!config) return { sent: false, reason: "Email isn't set up. Add the SMTP settings to .env." };
  const from = process.env.EMAIL_FROM || config.auth.user;
  try {
    await nodemailer.createTransport(config).sendMail({
      ...message,
      from: from.includes("<") ? from : { name: "CRM", address: from },
    });
    return { sent: true };
  } catch (error) {
    const { code, message: detail } = error as Error & { code?: string };
    console.error(`Email to ${message.to} failed (${code ?? "unknown"}): ${detail}`);
    if (code === "EAUTH") {
      return {
        sent: false,
        reason:
          "The mail server rejected the sign-in. Check SMTP_USER and SMTP_PASS; Gmail needs an app password.",
      };
    }
    if (code === "EENVELOPE") {
      return { sent: false, reason: "The mail server rejected the address.", badAddress: true };
    }
    return { sent: false, reason: "The mail server couldn't be reached or refused the message." };
  }
}
