import "server-only";
import { createTransport } from "nodemailer";
import { env } from "./env";

type Mail = {
  to: string;
  subject: string;
  text: string;
  /** Shown instead of the address of the mailbox. */
  fromName?: string;
  replyTo?: string;
  attachments?: { filename: string; content: Buffer }[];
};

export async function sendMail({ fromName, ...mail }: Mail) {
  if (!env.mail) throw new Error("Mail is not set up");
  const { transport, from } = env.mail;
  const address = from.match(/<(.+)>/)?.[1] ?? from;
  await createTransport(transport as string).sendMail({ from: { name: fromName ?? "Service CRM", address }, ...mail });
}
