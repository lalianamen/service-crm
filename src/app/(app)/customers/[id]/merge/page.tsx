import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowUpDown } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { EmptyState, PageHeader, Panel } from "@/components/panel";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPhone } from "@/lib/phone";
import { customerListSchema } from "@/schemas/customer";
import { mergeCustomers } from "@/server/customer-actions";
import { getCustomer, listCustomers, type Customer } from "@/server/customers";

function Card({ title, customer }: { title: string; customer: Customer }) {
  return (
    <Panel title={title}>
      <p className="font-semibold break-words">{customer.display_name}</p>
      <ul className="mt-1 text-muted-foreground">
        {customer.customer_contacts.map((c) => <li key={c.id} className="break-words">{c.type === "phone" ? formatPhone(c.value) : c.value}</li>)}
        {customer.addresses.map((a) => <li key={a.id} className="break-words">{[a.street, a.unit, a.city].filter(Boolean).join(", ")}</li>)}
      </ul>
    </Panel>
  );
}

/** Two cards of one person become one. The person finds the second card, sees both and confirms. */
export default async function MergePage({ params, searchParams }: PageProps<"/customers/[id]/merge">) {
  const { id } = await params;
  const query = await searchParams;
  const [keep, t] = await Promise.all([getCustomer(id), getTranslations()]);
  if (keep.deleted_at) redirect(`/customers/${id}`);
  const other = typeof query.with === "string" && query.with !== id ? await getCustomer(query.with) : null;
  if (other && !other.deleted_at)
    return (
      <>
        <PageHeader title={t("merge.title")} />
        <div className="grid gap-4">
          <Card title={t("merge.stays")} customer={keep} />
          <Link href={`/customers/${other.id}/merge?with=${keep.id}`} className={buttonClass({ variant: "outline", className: "justify-self-start" })}>
            <ArrowUpDown aria-hidden />
            {t("merge.swap")}
          </Link>
          <Card title={t("merge.goes")} customer={other} />
          <p>{t("merge.explain", { keep: keep.display_name, remove: other.display_name })}</p>
          <div>
            <ConfirmAction
              variant="default"
              size="lg"
              label={t("merge.run")}
              title={t("merge.confirm")}
              hint={t("merge.noUndo")}
              fields={{ keep: keep.id, remove: other.id }}
              action={mergeCustomers}
            />
          </div>
        </div>
      </>
    );
  const search = customerListSchema.parse({ q: query.q });
  const rows = search.q ? (await listCustomers(search)).rows.filter((c) => c.id !== id) : [];
  return (
    <>
      <PageHeader title={t("merge.title")} />
      <p className="mb-4 text-muted-foreground">{t("merge.find", { name: keep.display_name })}</p>
      <form role="search" className="mb-4 flex gap-2">
        <Input name="q" type="search" defaultValue={search.q} aria-label={t("merge.search")} placeholder={t("customers.search")} />
        <Button type="submit" variant="secondary">{t("common.search")}</Button>
      </form>
      {rows.length > 0 ? (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((c) => (
            <li key={c.id}>
              <Link href={`/customers/${id}/merge?with=${c.id}`} className="block min-h-12 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50">
                <span className="block font-semibold break-words">{c.display_name}</span>
                <span className="block text-sm break-words text-muted-foreground">{[c.phone && formatPhone(c.phone), c.address].filter(Boolean).join(", ")}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        search.q && <EmptyState title={t("jobs.emptySearch")} />
      )}
    </>
  );
}
