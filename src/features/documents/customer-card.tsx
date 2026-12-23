import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Mail, MapPin, MessageSquare, Phone } from "lucide-react";
import { Panel } from "@/components/panel";
import { buttonClass } from "@/components/ui/button";
import { routeTo } from "@/lib/address";
import { formatPhone, phoneHref } from "@/lib/phone";
import { PlaceMap } from "./place-map";

export type Contacts = { phones: string[]; email: string };
export type PlaceLines = { street: string; unit: string; city: string; state: string; zip: string; note: string };

const icon = buttonClass({ variant: "secondary", size: "icon" });

/** Calls, messages and letters in one press. */
export function ContactList({ phones, email }: Contacts) {
  const t = useTranslations("customers");
  return (
    <ul className="grid gap-2">
      {phones.map((phone) => (
        <li key={phone} className="flex items-center justify-between gap-2">
          {formatPhone(phone)}
          <span className="flex gap-2">
            <a href={phoneHref("sms", phone)} className={icon} aria-label={`${t("sms")}: ${phone}`}><MessageSquare aria-hidden /></a>
            <a href={phoneHref("tel", phone)} className={buttonClass({ size: "icon" })} aria-label={`${t("call")}: ${phone}`}><Phone aria-hidden /></a>
          </span>
        </li>
      ))}
      {email && (
        <li className="flex items-center justify-between gap-2">
          <span className="min-w-0 break-words">{email}</span>
          <a href={`mailto:${email}`} className={icon} aria-label={`${t("sendEmail")}: ${email}`}><Mail aria-hidden /></a>
        </li>
      )}
    </ul>
  );
}

/** Who it is for and where: the same card stands on the left of an estimate, a job and an invoice. */
export function CustomerCard({ name, href, phones, email, place, noPlace, map, children }: Contacts & {
  name: string;
  /** Null for those who may not open customers. */
  href: string | null;
  place: PlaceLines | null;
  noPlace?: string;
  map: boolean;
  children?: ReactNode;
}) {
  const t = useTranslations();
  const city = place ? [place.city, [place.state, place.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
  const address = place?.street ? `${place.street}, ${city}` : "";
  return (
    <Panel title={t("jobs.customer")}>
      <div className="grid gap-3">
        {href
          ? <Link href={href} className="justify-self-start text-lg font-semibold break-words text-primary underline underline-offset-4">{name}</Link>
          : <p className="text-lg font-semibold break-words">{name}</p>}
        <ContactList phones={phones} email={email} />
        {address ? (
          <div className="grid gap-3 border-t pt-3">
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 break-words">
                {[place!.street, place!.unit].filter(Boolean).join(", ")}
                {city && <span className="block">{city}</span>}
                {place!.note && <span className="block text-sm text-muted-foreground">{place!.note}</span>}
              </p>
              <a href={routeTo(address)} target="_blank" rel="noreferrer" className={icon} aria-label={`${t("customers.route")}: ${place!.street}`}><MapPin aria-hidden /></a>
            </div>
            {map && <PlaceMap address={address} />}
          </div>
        ) : noPlace && <p className="border-t pt-3 text-muted-foreground">{noPlace}</p>}
        {children}
      </div>
    </Panel>
  );
}
