"use server";

import { revalidatePath } from "next/cache";
import { sql } from "kysely";
import { z } from "zod";
import { formatCents } from "@/domain/money";
import { documentName, documentPdf } from "@/features/documents/document-pdf";
import { sendMail } from "@/lib/mail";
import { env } from "@/lib/env";
import { sendSchema } from "@/schemas/document";
import { MANAGERS, requireCompany } from "./context";
import { freeze } from "./documents";
import { getEstimate } from "./estimates";
import { getInvoice } from "./invoices";
import { errorCode, type FormState } from "./result";

export type SendState = FormState & { link?: string; text?: string; sent?: string };

/** Freezes the version, then sends it by email or gives a link to pass on. Nothing goes out without a person pressing the button. */
async function send(form: FormData, channel: "email" | "link"): Promise<SendState> {
  const { db, company } = await requireCompany(MANAGERS);
  const input = sendSchema.safeParse(Object.fromEntries(form));
  if (!input.success || (channel === "email" && !input.data.to)) return { error: "bad_email" };
  const { kind, id, to } = input.data;
  if (channel === "email" && !env.mail) return { error: "mail_off" };
  try {
    const { snapshot, logo } = kind === "invoice" ? await getInvoice(id) : await getEstimate(id);
    const { version, link } = await db((q) => freeze(q, company.id, kind, id, snapshot, true));
    const totals = snapshot.options.map((o) => o.total);
    const paid = snapshot.payments.reduce((sum, p) => sum + (p.kind === "refund" ? -p.amount_cents : p.amount_cents), 0);
    const name = kind === "invoice" ? "Invoice" : "Estimate";
    const amount =
      kind === "invoice" ? `Amount due: ${formatCents(Math.max(totals[0] - paid, 0))}` : totals.length > 1 ? `${totals.length} options to choose from` : `Total: ${formatCents(totals[0])}`;
    const text = `${name} #${snapshot.number} from ${snapshot.issuer.name}. ${amount}. ${link}`;
    if (channel === "email") {
      const lines = [
        `Hello ${snapshot.customer.name},`,
        snapshot.message,
        `${name} #${snapshot.number} from ${snapshot.issuer.name}. ${amount}.`,
        `${kind === "invoice" ? "View it online" : "View it online and approve or decline"}: ${link}`,
        snapshot.thanks,
        [snapshot.issuer.name, snapshot.issuer.phone, snapshot.issuer.email].filter(Boolean).join("\n"),
      ];
      try {
        await sendMail({
          to, subject: `${name} #${snapshot.number} from ${snapshot.issuer.name}`, text: lines.filter(Boolean).join("\n\n"),
          fromName: snapshot.issuer.name, replyTo: snapshot.issuer.email || undefined,
          attachments: [{ filename: documentName(snapshot), content: await documentPdf(snapshot, logo) }],
        });
      } catch {
        // the reason may quote the address, so it is not logged
        console.error("mail was not accepted");
        return { error: "mail_failed" };
      }
    }
    await db((q) => sql`select mark_sent(${company.id}, ${kind}, ${id}, ${version}, ${channel}, ${to})`.execute(q));
    revalidatePath("/", "layout");
    return channel === "email" ? { ok: true, sent: to } : { ok: true, link: link!, text };
  } catch (error) {
    return { error: errorCode(error) };
  }
}
export async function sendByEmail(_: SendState, form: FormData) {
  return send(form, "email");
}
export async function makeLink(_: SendState, form: FormData) {
  return send(form, "link");
}

/** Every link given out so far stops working. */
export async function revokeLinks(form: FormData) {
  const { db, company } = await requireCompany(MANAGERS);
  const { kind, id } = z.object({ kind: z.enum(["invoice", "estimate"]), id: z.uuid() }).parse(Object.fromEntries(form));
  await db((q) =>
    q
      .updateTable("document_links")
      .set({ revoked_at: new Date().toISOString() })
      .where("company_id", "=", company.id)
      .where(kind === "invoice" ? "invoice_id" : "estimate_id", "=", id)
      .where("revoked_at", "is", null)
      .execute(),
  );
  revalidatePath("/", "layout");
}
