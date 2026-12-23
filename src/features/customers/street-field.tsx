"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { LocateFixed } from "lucide-react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FoundAddress } from "@/lib/address";
import { cn } from "@/lib/utils";
import { addressesAt, confirmZip, suggestAddresses, type AddressAnswer } from "@/server/address-actions";

type Note = "searchDown" | "nothingHere" | "locationDenied" | "locationFailed" | "addZip" | "checkZip" | "locating";

/** The street, with suggestions while typing and by the location of the phone. Anything typed by hand is kept. */
export function StreetField({ id, label, error, field, onPick, onZip }: {
  id: string;
  label: string;
  error?: string;
  field: UseFormRegisterReturn;
  onPick: (address: FoundAddress) => void;
  /** The right ZIP for the address just picked. */
  onZip: (address: FoundAddress, zip: string) => void;
}) {
  const t = useTranslations("addressSearch");
  const [found, setFound] = useState<FoundAddress[]>([]);
  const [active, setActive] = useState(-1);
  const [note, setNote] = useState<Note>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // An answer counts only if nothing was typed or picked since the question.
  const turn = useRef(0);

  const restart = () => {
    clearTimeout(timer.current);
    setFound([]);
    setActive(-1);
    setNote(undefined);
    return ++turn.current;
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const show = (mine: number, answer: AddressAnswer, empty?: Note) => {
    if (turn.current !== mine) return;
    setFound(answer ?? []);
    setNote(answer ? (answer.length ? undefined : empty) : "searchDown");
  };
  const typed = (text: string) => {
    const mine = restart();
    if (text.trim().length < 3) return;
    timer.current = setTimeout(async () => show(mine, await suggestAddresses(text).catch(() => null)), 300);
  };
  const locate = () => {
    const mine = restart();
    if (!navigator.geolocation) return setNote("locationFailed");
    setNote("locating");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) =>
        show(mine, await addressesAt({ lat: coords.latitude, lon: coords.longitude }).catch(() => null), "nothingHere"),
      (problem) => {
        if (turn.current === mine) setNote(problem.code === problem.PERMISSION_DENIED ? "locationDenied" : "locationFailed");
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  };
  const pick = async (address: FoundAddress) => {
    const mine = restart();
    onPick(address);
    const { street, city, state, zip } = address;
    const confirmed = await confirmZip({ street, city, state, zip }).catch(() => null);
    if (turn.current !== mine) return;
    if (confirmed) onZip(address, confirmed);
    else setNote(zip ? "checkZip" : "addZip");
  };
  const keys = (event: KeyboardEvent) => {
    if (!found.length) return;
    if (event.key === "ArrowDown") setActive((active + 1) % found.length);
    else if (event.key === "ArrowUp") setActive((active <= 0 ? found.length : active) - 1);
    else if (event.key === "Enter" && active >= 0) void pick(found[active]);
    else if (event.key === "Escape") restart();
    else return;
    event.preventDefault();
  };

  return (
    <div
      className="col-span-6 grid gap-2"
      onBlur={(event) => {
        if (found.length && !event.currentTarget.contains(event.relatedTarget)) restart();
      }}
    >
      <Field id={id} label={label} error={error}>
        <Input
          id={id}
          autoComplete="off"
          role="combobox"
          aria-expanded={found.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          {...field}
          onChange={(event) => {
            void field.onChange(event);
            typed(event.target.value);
          }}
          onKeyDown={keys}
        />
      </Field>
      <ul id={`${id}-list`} role="listbox" aria-label={t("list")} className={cn("divide-y rounded-lg border", !found.length && "hidden")}>
        {found.map((address, i) => (
          <li
            key={i}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === active}
            // keeps the cursor, and the keyboard of the phone, in the field
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void pick(address)}
            className="flex min-h-11 cursor-pointer flex-col justify-center px-3 py-1.5 break-words hover:bg-accent aria-selected:bg-accent"
          >
            {address.street}
            <span className="text-sm text-muted-foreground">
              {[address.city, address.state].filter(Boolean).join(", ")}
            </span>
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" className="min-h-11 justify-self-start" disabled={note === "locating"} onClick={locate}>
        <LocateFixed aria-hidden />
        {note === "locating" ? t("locating") : t("here")}
      </Button>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {note && note !== "locating" && t(note)}
      </p>
    </div>
  );
}
