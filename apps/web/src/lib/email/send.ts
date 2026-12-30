import "server-only";
import nodemailer from "nodemailer";

const MAILBOX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

// Sends mail from the organisation's own mailbox over SMTP (ADR-019, I7).
// Credentials are server-only env vars: never NEXT_PUBLIC_, never in git.
// Returns false instead of throwing, so a mail failure never loses an invite:
// the owner still gets the link to copy.
export async function sendMail(message: { to: string; subject: string; text: string; html: string }): Promise<boolean> {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT ?? "465");
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  const from = process.env.EMAIL_FROM;
  const to = message.to.trim();
  if (!host || !user || !pass || !from || !Number.isInteger(port) || port < 1 || port > 65535) return false;
  if (to.length > 254 || /[\r\n]/.test(message.to) || !MAILBOX.test(to)) return false;

  try {
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      disableFileAccess: true,
      disableUrlAccess: true,
      maxRecipients: 1,
      auth: { user, pass },
      // A mail server that stops answering must not hold the request for minutes.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000
    });
    await transport.sendMail({ from, to, subject: message.subject, text: message.text, html: message.html });
    return true;
  } catch {
    return false;
  }
}
