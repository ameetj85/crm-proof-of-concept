import { buttonEmail, escapeHtml } from "@/lib/email-layout";

export const RESET_MINUTES = 60;

export const passwordResetUrl = (token: string) =>
  `${process.env.BETTER_AUTH_URL ?? ""}/reset-password?token=${encodeURIComponent(token)}`;

export function passwordResetEmail(to: string, token: string) {
  const link = passwordResetUrl(token);
  const intro = `Someone asked to reset the password for ${to}.`;
  const outro = `This link works once and expires in ${RESET_MINUTES} minutes. Choosing a new password signs you out everywhere.`;
  const ignore = "If it wasn't you, ignore this email. Your password stays the same.";
  return {
    to,
    subject: "Reset your CRM password",
    text: [intro, `Choose a new password: ${link}`, outro, ignore].join("\n\n"),
    html: buttonEmail({
      heading: "Reset your password",
      intro: escapeHtml(intro),
      button: "Choose a new password",
      link,
      outro: escapeHtml(outro),
      ignore,
    }),
  };
}
