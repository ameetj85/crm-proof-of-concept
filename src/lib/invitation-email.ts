import type { Role } from "@/lib/permissions";

const ROLE_SUMMARY: Record<Role, string> = {
  admin: "manage users and settings, and see all records",
  manager: "see and manage the whole team's records",
  rep: "manage your own leads, contacts and deals",
};

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

type Invitation = { email: string; role: Role; invitedBy: string; link: string; expiresAt: Date };

/** Inline styles only: most mail clients ignore stylesheets. */
export function invitationEmail({ email, role, invitedBy, link, expiresAt }: Invitation) {
  const expires = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(expiresAt);
  const access = `As ${role === "admin" ? "an" : "a"} ${role}, you'll be able to ${ROLE_SUMMARY[role]}.`;
  const once = `This link works once and expires on ${expires}.`;
  const ignore = "If you weren't expecting this, you can ignore this email.";
  const [safeName, safeEmail, safeLink] = [invitedBy, email, link].map(escapeHtml);

  return {
    to: email,
    subject: `${invitedBy.replace(/\s+/g, " ")} invited you to the CRM`,
    text: [
      `${invitedBy} invited you to join the CRM.`,
      access,
      `Create your account: ${link}`,
      `You'll sign in with ${email}. ${once}`,
      ignore,
    ].join("\n\n"),
    html: `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f5f3ff;font-family:Arial,Helvetica,sans-serif;color:#18181b">
  <div style="max-width:480px;margin:0 auto;padding:32px;background:#ffffff;border-radius:12px">
    <h1 style="margin:0 0 16px;font-size:20px">You're invited to the CRM</h1>
    <p style="margin:0 0 16px;line-height:1.5"><strong>${safeName}</strong> invited you to join. ${escapeHtml(access)}</p>
    <p style="margin:24px 0">
      <a href="${safeLink}" style="display:inline-block;padding:12px 20px;border-radius:8px;background-color:#7c3aed;background-image:linear-gradient(135deg,#6d28d9,#9333ea);color:#ffffff;font-weight:bold;text-decoration:none">Create your account</a>
    </p>
    <p style="margin:0 0 16px;line-height:1.5">You'll sign in with <strong>${safeEmail}</strong>. ${escapeHtml(once)}</p>
    <p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#52525b">Button not working? Copy this link into your browser:<br><a href="${safeLink}" style="color:#7c3aed;word-break:break-all">${safeLink}</a></p>
    <p style="margin:0;font-size:13px;color:#52525b">${escapeHtml(ignore)}</p>
  </div>
</body>
</html>`,
  };
}
