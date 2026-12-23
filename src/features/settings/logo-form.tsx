"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { FormMessage } from "@/components/form-message";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { setLogo } from "@/server/company-actions";
import type { FormState } from "@/server/result";

const MAX = 300 * 1024;

/** Drawn again as a small PNG: the server and the PDF then meet only one kind of picture, without hidden data. */
async function toPng(file: File): Promise<string | null> {
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return null;
  for (const side of [900, 600, 400, 250]) {
    const scale = Math.min(1, side / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL("image/png").split(",")[1];
    if (png.length * 0.75 <= MAX) return png;
  }
  return null;
}

export function LogoForm({ company, logo }: { company: string; logo: string | null }) {
  const t = useTranslations("settings");
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<FormState>({});
  const [busy, setBusy] = useState(false);
  const save = async (png: string | null) => {
    setBusy(true);
    setState(await setLogo(company, png).catch(() => ({ error: "unknown" as const })));
    setBusy(false);
  };
  return (
    <Panel title={t("logo")} className="mb-4">
      <div className="grid justify-items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- the picture is inside the page already */}
        {logo && <img src={`data:image/png;base64,${logo}`} alt={t("logo")} className="max-h-24 max-w-64 rounded-lg border bg-white object-contain p-2" />}
        <p className="text-sm text-muted-foreground">{t("logoHint")}</p>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-label={t("logo")}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            const png = await toPng(file);
            if (png) await save(png);
            else setState({ error: "bad_image" });
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>{t("logoChoose")}</Button>
          {logo && <Button type="button" variant="outline" disabled={busy} onClick={() => save(null)}>{t("logoRemove")}</Button>}
        </div>
        <FormMessage state={state} />
      </div>
    </Panel>
  );
}
