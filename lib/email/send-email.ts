import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";

let cachedTransporter: Transporter<SMTPTransport.SentMessageInfo> | null = null;

function getTransporter() {
  const user = process.env.GMAIL_SMTP_USER;
  const pass = process.env.GMAIL_SMTP_APP_PASSWORD;
  if (!user || !pass) {
    throw new Error(
      "Configure GMAIL_SMTP_USER and GMAIL_SMTP_APP_PASSWORD to send email."
    );
  }

  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user, pass },
    });
  }

  return { transporter: cachedTransporter, user };
}

export interface SendEmailOptions {
  /** Every real recipient goes in bcc, never to/cc -- a group reminder
   *  shouldn't expose everyone else's email address to everyone else. */
  bcc: string[];
  subject: string;
  text: string;
}

export async function sendEmail({ bcc, subject, text }: SendEmailOptions): Promise<number> {
  if (bcc.length === 0) throw new Error("No recipients to send to.");
  const { transporter, user } = getTransporter();

  // "to" is the sending account itself (never empty, and never one of
  // the real recipients) -- some mail providers flag/reject a message
  // with no visible "to" address at all, even when bcc is set.
  const info = await transporter.sendMail({
    from: user, to: user, bcc: bcc.map((address) => ({ name: "", address })), subject, text,
  });
  const accepted = new Set(info.accepted);
  return bcc.filter((address) => accepted.has(address)).length;
}
