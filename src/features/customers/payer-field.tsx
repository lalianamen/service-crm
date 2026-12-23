"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPhone } from "@/lib/phone";
import { searchPayers } from "@/server/customer-actions";

type Payer = { id: string; display_name: string; phone?: string | null };

export function PayerField({ customerId, initial, onChange }: {
  customerId: string | null;
  initial: Payer | null;
  onChange: (id: string | null) => void;
}) {
  const t = useTranslations("customerForm");
  const [payer, setPayer] = useState(initial);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Payer[]>([]);

  useEffect(() => {
    if (query.trim().length < 2) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const list = await searchPayers(query, customerId).catch(() => []);
      if (!stale) setFound(list);
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, customerId]);

  const choose = (next: Payer | null) => {
    setPayer(next);
    setQuery("");
    setFound([]);
    onChange(next?.id ?? null);
  };

  return (
    <Field id="payer" label={t("billsTo")} hint={payer ? undefined : t("billsToHint")}>
      {payer ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-1">
          <span className="min-w-0 break-words">{payer.display_name}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => choose(null)}>
            {t("clear")}
          </Button>
        </div>
      ) : (
        <>
          <Input id="payer" type="search" placeholder={t("billsToSelf")} value={query} autoComplete="off" onChange={(e) => setQuery(e.target.value)} />
          {query.trim().length >= 2 && found.length > 0 && (
            <ul className="divide-y rounded-lg border">
              {found.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => choose(c)} className="min-h-11 w-full px-3 text-left hover:bg-accent">
                    {c.display_name} {c.phone && <span className="text-sm text-muted-foreground">{formatPhone(c.phone)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Field>
  );
}
