import { buttonEmail, escapeHtml } from "@/lib/email-layout";
import type { Role } from "@/lib/permissions";

const ROLE_SUMMARY: Record<Role, string> = {
  admin: "manage users and settings, and see all records",
  manager: "see and manage the whole team's records",
  rep: "manage your own leads, contacts and deals",
};

type Invitation = { email: string; role: Role; invitedBy: string; link: string; expiresAt: Date };

export function invitationEmail({ email, role, invitedBy, link, expiresAt }: Invitation) {
  const expires = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(expiresAt);
  const access = `As ${role === "admin" ? "an" : "a"} ${role}, you'll be able to ${ROLE_SUMMARY[role]}.`;
  const once = `This link works once and expires on ${expires}.`;
  const ignore = "If you weren't expecting this, you can ignore this email.";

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
    html: buttonEmail({
      heading: "You're invited to the CRM",
      intro: `<strong>${escapeHtml(invitedBy)}</strong> invited you to join. ${escapeHtml(access)}`,
      button: "Create your account",
      link,
      outro: `You'll sign in with <strong>${escapeHtml(email)}</strong>. ${escapeHtml(once)}`,
      ignore,
    }),
  };
}
