import "server-only";
import { sql } from "kysely";
import { isBought } from "@/domain/blocks";
import { lineTotal } from "@/domain/money";
import type { Db } from "@/lib/db";
import type { JobData, OptionData } from "@/schemas/job";
import type { Duplicate } from "./customer-actions";

/** Lines of the form the way the database takes them, for a job and for an option of an estimate. */
export function linesOf(option: Pick<OptionData, "items">) {
  return option.items.map(({ price, cost, children, ...item }) => {
    const lines = children.map(({ price: childPrice, ...child }) => ({ ...child, kind: item.kind, price_cents: childPrice ?? 0 }));
    const line = { ...item, supplier: isBought(item.kind) ? item.supplier : "", price_cents: price ?? 0, children: lines };
    // The price of a line with priced sub-lines is their sum, so that the price list gets the real one.
    return lines.some((c) => c.price_cents > 0)
      ? { ...line, quantity: 1, price_cents: lineTotal(line), cost_cents: cost }
      : { ...line, cost_cents: cost };
  });
}

/** The chosen customer, or the one typed in the form, who is saved now. People who look the same are returned instead. */
export async function customerOf(q: Db, companyId: string, requestId: string, job: JobData, ignoreDuplicates: boolean): Promise<string | Duplicate[]> {
  let customerId = job.customer_id;
  if (!customerId && job.new_customer) {
    const { name, phone, type } = job.new_customer;
    const [first, ...rest] = name.split(/\s+/);
    const customer = JSON.stringify({
      type,
      ...(type === "business" ? { company_name: name } : { first_name: first, last_name: rest.join(" ") }),
      contacts: phone ? [{ type: "phone", value: phone, is_primary: true }] : [],
    });
    if (!ignoreDuplicates) {
      const { rows } = await sql<Duplicate>`select * from find_customer_duplicates(${companyId}, null, ${customer})`.execute(q);
      if (rows.length) return rows;
    }
    const { rows } = await sql<{ id: string }>`select save_customer(${companyId}, null, ${requestId}, ${customer}) as id`.execute(q);
    customerId = rows[0].id;
  }
  return customerId!;
}

/** The request became a job or an estimate. */
export const convertLead = (q: Db, companyId: string, leadId: string, customerId: string, made: { job_id: string } | { estimate_id: string }) =>
  q.updateTable("leads").set({ ...made, customer_id: customerId, status: "converted" }).where("company_id", "=", companyId).where("id", "=", leadId).execute();
