export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * An email with one button. `intro` and `outro` are HTML: escape anything a user typed. Inline
 * styles only, because most mail clients ignore stylesheets.
 */
export function buttonEmail(email: {
  heading: string;
  intro: string;
  button: string;
  link: string;
  outro: string;
  ignore: string;
}) {
  const link = escapeHtml(email.link);
  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f5f3ff;font-family:Arial,Helvetica,sans-serif;color:#18181b">
  <div style="max-width:480px;margin:0 auto;padding:32px;background:#ffffff;border-radius:12px">
    <h1 style="margin:0 0 16px;font-size:20px">${escapeHtml(email.heading)}</h1>
    <p style="margin:0 0 16px;line-height:1.5">${email.intro}</p>
    <p style="margin:24px 0">
      <a href="${link}" style="display:inline-block;padding:12px 20px;border-radius:8px;background-color:#7c3aed;background-image:linear-gradient(135deg,#6d28d9,#9333ea);color:#ffffff;font-weight:bold;text-decoration:none">${escapeHtml(email.button)}</a>
    </p>
    <p style="margin:0 0 16px;line-height:1.5">${email.outro}</p>
    <p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#52525b">Button not working? Copy this link into your browser:<br><a href="${link}" style="color:#7c3aed;word-break:break-all">${link}</a></p>
    <p style="margin:0;font-size:13px;color:#52525b">${escapeHtml(email.ignore)}</p>
  </div>
</body>
</html>`;
}
