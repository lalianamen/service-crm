"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { routeTo } from "@/lib/address";

/** Pictures already asked for: going back and forth between pages costs nothing. */
const known = new Map<string, Promise<string | null>>();
const load = (address: string) => {
  const map = known.get(address) ?? fetch("/map", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) })
    .then(async (r) => (r.ok && r.headers.get("content-type")?.startsWith("image/") ? URL.createObjectURL(await r.blob()) : null))
    .catch(() => null);
  known.set(address, map);
  return map;
};

/** The place on a map; a press opens the way there. Nothing when the address is not found. */
export function PlaceMap({ address, wait = 0 }: { address: string; /** While the address is being typed. */ wait?: number }) {
  const t = useTranslations("customers");
  const [map, setMap] = useState<{ address: string; url: string | null }>();
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      const url = await load(address);
      if (!stale) setMap({ address, url });
    }, wait);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [address, wait]);
  const ready = map?.address === address ? map : undefined;
  if (ready && !ready.url) return null;
  return (
    <div>
      <a href={routeTo(address)} target="_blank" rel="noreferrer" aria-label={`${t("map")}: ${address}`}
      className="block aspect-[5/2] lg:aspect-[8/5] overflow-hidden rounded-lg border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      {/* eslint-disable-next-line @next/next/no-img-element -- the picture is made in the browser from an answer to a POST */}
      {ready && <img src={ready.url!} alt="" className="size-full object-cover" />}
    </a>
      <p className="mt-1 text-xs text-muted-foreground">
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors, OpenMapTiles</a>,{" "}
        <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Powered by Geoapify</a>
      </p>
    </div>
  );
}
