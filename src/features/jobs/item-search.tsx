"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { formatCents } from "@/domain/money";
import { cn } from "@/lib/utils";
import type { ItemKind } from "@/schemas/job";
import type { PriceSuggestion } from "@/server/price";
import { searchPrice } from "@/server/price-actions";

/** Opens with the "+" of a block: picks from this section of the price list, or adds what was typed. */
export function ItemSearch({ kind, onPick, onType, onClose }: {
  kind: ItemKind;
  onPick: (item: PriceSuggestion) => void;
  onType: (name: string) => void;
  /** Something was chosen, or the field was left empty. */
  onClose: () => void;
}) {
  const t = useTranslations("jobs");
  const kinds = useTranslations("kinds");
  const price = useTranslations("price");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(true);
  const [found, setFound] = useState<PriceSuggestion[]>([]);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const text = query.trim();
  const same = found.find((i) => i.name.toLowerCase() === text.toLowerCase());
  const canType = text !== "" && !same;
  const count = found.length + (canType ? 1 : 0);
  const id = `add-${kind}`;

  useEffect(() => {
    if (!open) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const list = await searchPrice(kind, text).catch(() => []);
      if (!stale) {
        setFound(list);
        setActive(-1);
      }
    }, text ? 200 : 0);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, kind, text]);

  const done = () => {
    setOpen(false);
    onClose();
  };
  const choose = (index: number) => {
    if (index < found.length) onPick(found[index]);
    else onType(text);
    done();
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault(); // never sends the whole job
      if (active >= 0) choose(active);
      else if (same) choose(found.indexOf(same));
      else if (text) choose(found.length);
    } else if (event.key === "ArrowDown" && count) {
      event.preventDefault();
      setActive((active + 1) % count);
    } else if (event.key === "ArrowUp" && count) {
      event.preventDefault();
      setActive((active <= 0 ? count : active) - 1);
    } else if (event.key === "Escape") onClose();
  };
  const option = (index: number) => ({
    id: `${id}-${index}`,
    role: "option",
    "aria-selected": index === active,
    // keeps the cursor in the field until the choice is made
    onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault(),
    onClick: () => choose(index),
    className: "flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-accent aria-selected:bg-accent",
  });
  const shown = open && count > 0;
  return (
    <div className="grid gap-2">
      <Input
        ref={input}
        autoFocus
        id={id}
        role="combobox"
        aria-label={t(`addTo_${kind}`)}
        placeholder={t(`addTo_${kind}`)}
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
        autoComplete="off"
        maxLength={300}
        value={query}
        onFocus={() => {
          setOpen(true);
          // on a phone the keyboard would cover the list below the field
          if (window.matchMedia("(pointer: coarse)").matches) setTimeout(() => input.current?.scrollIntoView({ block: "start" }), 300);
        }}
        onBlur={() => (text ? setOpen(false) : onClose())}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={keys}
      />
      <ul id={`${id}-list`} role="listbox" aria-label={t("suggestions", { kind: kinds(kind) })} className={cn("divide-y overflow-hidden rounded-lg border", !shown && "hidden")}>
        {shown && found.map((item, i) => (
          <li key={item.id} {...option(i)}>
            <span className="min-w-0 flex-1 break-words">{item.name}</span>
            <span className={cn("tabular-nums", item.price_cents === null && "text-sm text-muted-foreground")}>
              {item.price_cents === null ? price("noPrice") : formatCents(item.price_cents)}
            </span>
          </li>
        ))}
        {shown && canType && (
          <li {...option(found.length)}>
            <Plus className="size-5 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 font-medium break-words">{t("addTyped", { name: text })}</span>
          </li>
        )}
      </ul>
    </div>
  );
}
