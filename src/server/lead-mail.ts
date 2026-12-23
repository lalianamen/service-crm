import "server-only";
import { env } from "@/lib/env";
import { sendMail } from "@/lib/mail";
import { formatPhone } from "@/lib/phone";

/** A letter to the company about a lead that came by itself. Without a mailbox the lead just waits in the CRM. */
export async function mailLead(to: string | null, id: string, lead: { name: string; phone: string; address: string; note: string }) {
  if (!env.mail || !to) return;
  const text = [lead.name, formatPhone(lead.phone), lead.address, "", lead.note, "", `${env.appUrl}/leads/${id}`].join("\n");
  await sendMail({ to, subject: `Новая заявка: ${lead.name || formatPhone(lead.phone)}`, text }).catch(() => console.error("lead letter not sent"));
}
