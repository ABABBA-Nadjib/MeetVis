/** Sends the password-reset email. Without SMTP_HOST (development) the link is printed to the server console only. */
export async function sendResetEmail(to, link) {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;
  if (!SMTP_HOST) { console.log(`\n[DEV MODE – no SMTP configured] Password reset link for ${to}:\n${link}\n`); return; }
  const { default: nodemailer } = await import("nodemailer");
  const t = nodemailer.createTransport({ host: SMTP_HOST, port: +(SMTP_PORT || 587), secure: SMTP_SECURE === "1", auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined });
  await t.sendMail({
    from: MAIL_FROM || "MeetViz <no-reply@localhost>", to, subject: "Reset your MeetViz password",
    text: `We received a request to reset your MeetViz password.\n\nOpen this link within 30 minutes:\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
    html: `<p>We received a request to reset your MeetViz password.</p><p><a href="${link}">Reset your password</a> (valid for 30 minutes)</p><p>If you did not ask for this, you can ignore this email.</p>`,
  });
}
