"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPhone } from "@/lib/phone";
import { searchCustomers, type CustomerOption } from "@/server/job-actions";

/** Finds a customer, or hands over what was typed to make a new one. */
export function CustomerSearch({ error, onChoose, onNew }: {
  error?: string;
  onChoose: (customer: { id: string; name: string }) => void;
  onNew: (typed: string) => void;
}) {
  const t = useTranslations("jobs");
  const customers = useTranslations("customers");
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<CustomerOption[]>([]);
  const text = query.trim();

  useEffect(() => {
    let stale = false;
    // empty text gives the customers added last
    const timer = setTimeout(async () => {
      const list = await searchCustomers(text).catch(() => []);
      if (!stale) setFound(list);
    }, text ? 250 : 0);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text]);

  const row = "flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-60";
  return (
    <div className="grid gap-2">
      <Input
        id="customer"
        type="search"
        autoComplete="off"
        aria-label={t("findCustomer")}
        placeholder={t("findCustomer")}
        value={query}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "customer-error" : undefined}
        onChange={(e) => setQuery(e.target.value)}
        // Enter here must not send the whole job
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
      />
      {error && <p id="customer-error" role="alert" className="text-sm text-destructive">{error}</p>}
      <ul className="divide-y overflow-hidden rounded-lg border">
        <li>
          <button type="button" className={row} onClick={() => onNew(text)}>
            <Plus className="size-5 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 font-medium break-words">{text ? t("addCustomer", { name: text }) : t("newCustomer")}</span>
          </button>
        </li>
        {found.map((c) => (
          <li key={c.id}>
            <button type="button" className={row} disabled={c.do_not_service} onClick={() => onChoose({ id: c.id, name: c.name })}>
              <span className="min-w-0 flex-1">
                <span className="block break-words">{c.name}</span>
                <span className="block text-sm break-words text-muted-foreground">
                  {[c.phone && formatPhone(c.phone), c.address].filter(Boolean).join(", ")}
                </span>
              </span>
              {c.do_not_service && <Badge variant="destructive">{customers("doNotService")}</Badge>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ChosenCustomer({ id, name, onChange }: { id: string | null; name: string; onChange?: () => void }) {
  const t = useTranslations("jobs");
  return (
    <div className="flex items-center justify-between gap-3">
      {id ? (
        <Link href={`/customers/${id}`} target="_blank" className="min-w-0 text-lg font-semibold break-words underline-offset-4 hover:underline">{name}</Link>
      ) : (
        <span className="font-semibold">{t("newCustomer")}</span>
      )}
      {onChange && <Button type="button" variant="outline" size="sm" onClick={onChange}>{t("change")}</Button>}
    </div>
  );
}
