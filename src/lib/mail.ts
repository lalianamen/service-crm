import "server-only";
import { createTransport } from "nodemailer";
import { env } from "./env";

export async function sendMail(to: string, subject: string, text: string) {
  if (!env.smtpUrl) throw new Error("SMTP_URL is not set");
  await createTransport(env.smtpUrl).sendMail({ from: env.mailFrom, to, subject, text });
}
