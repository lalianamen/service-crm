import { strToU8, zipSync } from "fflate";
import { sql } from "kysely";
import { toCsv } from "@/lib/csv";
import { requireCompany } from "@/server/context";

/** Everything of this company as tables, with the names of columns the import of this CRM knows. */
const tables = {
  customers: `select c.id as customer_id, c.display_name as name, c.first_name, c.last_name, c.company_name as company, c.type::text, c.source, c.payment_terms_days as terms,
      p.phones[1] as phone, p.phones[2] as phone2, p.phones[3] as phone3, p.email, a.street, a.unit, a.city, a.state, a.zip, c.created_at as created
    from customers c
    left join lateral (select array_agg(k.value order by k.is_primary desc, k.created_at) filter (where k.type = 'phone') as phones,
      string_agg(k.value, '; ') filter (where k.type = 'email') as email from customer_contacts k where k.customer_id = c.id and k.deleted_at is null) p on true
    left join lateral (select * from addresses x where x.customer_id = c.id and x.deleted_at is null order by x.is_office desc, x.created_at limit 1) a on true
    where c.company_id = $1 and c.deleted_at is null order by c.created_at`,
  jobs: `select j.number, j.customer_id, c.display_name as name, j.street, j.unit, j.city, j.state, j.zip, j.title, j.status::text, j.created_at as created, j.scheduled_start as scheduled, j.completed_at as completed,
      j.total_cents / 100.0 as total, j.tax_cents / 100.0 as tax, j.discount_cents / 100.0 as discount, j.note, array_to_string(j.tags, ', ') as tags, j.source,
      l.name as item_name, l.description as item_description, l.kind::text as item_kind, l.quantity, l.price_cents / 100.0 as price, k.cost_cents / 100.0 as cost
    from jobs j join customers c on c.id = j.customer_id
    left join line_items l on l.job_id = j.id and l.parent_id is null and l.deleted_at is null and l.kind::text <> all (j.blocks_off) left join line_item_costs k on k.line_item_id = l.id
    where j.company_id = $1 and j.deleted_at is null order by j.number, l.position`,
  estimates: `select e.number, e.customer_id, c.display_name as name, e.street, e.unit, e.city, e.state, e.zip, coalesce(nullif(o.name, ''), 'Option ' || (o.position + 1)) as option, e.title,
      case o.status when 'approved' then 'won' when 'declined' then 'lost' else 'open' end as status, e.created_at as created, e.valid_until,
      o.total_cents / 100.0 as total, o.tax_cents / 100.0 as tax, o.discount_cents / 100.0 as discount, e.note,
      i ->> 'name' as item_name, i ->> 'description' as item_description, i ->> 'kind' as item_kind, i ->> 'quantity' as quantity, (i ->> 'price_cents')::bigint / 100.0 as price, (i ->> 'cost_cents')::bigint / 100.0 as cost
    from estimates e join customers c on c.id = e.customer_id join estimate_options o on o.estimate_id = e.id and o.deleted_at is null left join lateral jsonb_array_elements(o.items) i on i ->> 'kind' <> all (o.blocks_off)
    where e.company_id = $1 and e.deleted_at is null order by e.number, o.position`,
  invoices: `select i.number, j.number as job_number, c.display_name as name, j.title, i.status, i.invoice_date as date, i.due_date as due, j.total_cents / 100.0 as total, i.message
    from invoices i join jobs j on j.id = i.job_id and j.deleted_at is null join customers c on c.id = j.customer_id where i.company_id = $1 order by i.number`,
  payments: `select p.id, i.number as invoice_number, j.number as job_number, p.paid_on as date, case p.kind when 'refund' then -p.amount_cents else p.amount_cents end / 100.0 as amount, p.method, p.note, p.check_number
    from payments p join jobs j on j.id = p.job_id and j.deleted_at is null left join invoices i on i.job_id = j.id and i.status <> 'void' where p.company_id = $1 and p.deleted_at is null order by p.paid_on, p.created_at`,
};

export async function GET() {
  const { db, company } = await requireCompany(["owner"]);
  const files = await db(async (q) => {
    const result: Record<string, Uint8Array> = {};
    for (const [name, text] of Object.entries(tables)) {
      const [before, after] = text.split("$1");
      const { rows } = await sql<Record<string, string | number | null>>`${sql.raw(before)}${company.id}${sql.raw(after)}`.execute(q);
      const columns = Object.keys(rows[0] ?? {});
      // sums arrive as text; a number must not get the mark that disarms formulas
      const cell = (value: string | number | null) => (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value) && !/^0\d/.test(value) ? Number(value) : value);
      result[`${name}.csv`] = strToU8(toCsv([columns, ...rows.map((r) => columns.map((c) => (["phone", "phone2", "phone3", "zip"].includes(c) ? r[c] : cell(r[c]))))]));
    }
    return result;
  });
  return new Response(new Uint8Array(zipSync(files)), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="crm-${new Date().toISOString().slice(0, 10)}.zip"`, "Cache-Control": "no-store" },
  });
}
