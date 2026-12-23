"use client";

import { useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Camera, ImagePlus, TriangleAlert, WandSparkles, X } from "lucide-react";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { itemKinds, type ItemKind } from "@/domain/blocks";
import { formatCents } from "@/domain/money";
import { MAX_PHOTOS, type SeenPhoto } from "@/schemas/assistant";
import { draftDescription, draftJob, type AssistantDraft, type DescriptionDraft } from "@/server/assistant-actions";
import type { ErrorCode } from "@/server/result";
import { Dictation, useCanDictate } from "./dictation";
import { photoToRead } from "./shrink";

const Warning = ({ children }: { children: ReactNode }) => (
  <p className="flex gap-1.5 text-sm text-warning-foreground"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{children}</p>
);

/** The small button that opens the assistant next to a block or a field. */
export function MagicButton({ label, open, onClick, disabled }: { label: string; open: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <Button type="button" variant="ghost" size="icon" className="text-primary" aria-expanded={open} aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <WandSparkles aria-hidden />
    </Button>
  );
}

type Shown = { photos: SeenPhoto[]; question: string };

/**
 * Words, voice and photos on one side, an offer to look through on the other. It stands inside the form and covers nothing,
 * so the form can be filled by hand meanwhile.
 */
function Magic<D extends Shown>({ id, title, hint, available, optional = false, ask, show, takeLabel, onTake, onClose }: {
  id: string;
  title: string;
  hint: string;
  available: boolean;
  /** May be asked without words: there is a text to improve. */
  optional?: boolean;
  ask: (said: { text: string; photos: string[] }) => Promise<{ draft: D } | { error: ErrorCode }>;
  show: (draft: D) => ReactNode;
  takeLabel: string;
  onTake: (draft: D) => void;
  onClose: () => void;
}) {
  const t = useTranslations("assistant");
  const dictates = useCanDictate();
  const [text, setText] = useState("");
  const said = useRef("");
  const [photos, setPhotos] = useState<string[]>([]);
  // the photos the offer was made from: others may be added while it is read
  const [offer, setOffer] = useState<{ draft: D; photos: string[] }>();
  const [error, setError] = useState<ErrorCode>();
  const [busy, setBusy] = useState(false);
  const [unread, setUnread] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const album = useRef<HTMLInputElement>(null);
  const write = (value: string) => {
    said.current = value.slice(0, 4000);
    setText(said.current);
  };

  const addPhotos = async (input: HTMLInputElement) => {
    const files = Array.from(input.files ?? []);
    input.value = "";
    setUnread(false);
    for (const file of files) {
      const url = await photoToRead(file);
      if (url) setPhotos((all) => (all.length < MAX_PHOTOS ? [...all, url] : all));
      else setUnread(true);
    }
  };
  const make = async () => {
    setBusy(true);
    setError(undefined);
    const result = await ask({ text, photos: photos.map((url) => url.slice(url.indexOf(",") + 1)) }).catch(() => ({ error: "assistant_failed" as const }));
    if ("draft" in result) setOffer({ draft: result.draft, photos });
    else setError(result.error);
    setBusy(false);
  };

  return (
    <section aria-label={title} className="grid gap-3 rounded-lg border border-primary/40 bg-card p-3">
      <div className="flex items-center gap-2">
        <WandSparkles className="size-5 text-primary" aria-hidden />
        <h3 className="mr-auto font-semibold">{title}</h3>
        <Button type="button" variant="ghost" size="icon" aria-label={t("close")} onClick={onClose}><X aria-hidden /></Button>
      </div>
      {!available ? <p>{t("off")}</p> : (
        <>
          <Field id={id} label={t("label")} hint={dictates ? t("privacy") : `${t("keyboard")} ${t("privacy")}`}>
            <Textarea id={id} value={text} maxLength={4000} placeholder={hint} className="min-h-24" autoFocus onChange={(e) => write(e.target.value)} />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Dictation read={() => said.current} write={write} wide />
            <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" aria-label={t("takePhoto")} onChange={(e) => addPhotos(e.target)} />
            <input ref={album} type="file" accept="image/*" multiple className="hidden" aria-label={t("choosePhoto")} onChange={(e) => addPhotos(e.target)} />
            {/* a computer has no camera to open, there the first button would do the same as the second */}
            <Button type="button" variant="outline" size="lg" className="hidden pointer-coarse:inline-flex" disabled={photos.length >= MAX_PHOTOS} onClick={() => camera.current?.click()}><Camera aria-hidden />{t("takePhoto")}</Button>
            <Button type="button" variant="outline" size="lg" disabled={photos.length >= MAX_PHOTOS} onClick={() => album.current?.click()}><ImagePlus aria-hidden />{t("choosePhoto")}</Button>
          </div>
          {photos.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label={t("photos")}>
              {photos.map((url, i) => (
                <li key={url} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a picture from this device */}
                  <img src={url} alt={t("photo", { number: i + 1 })} className="size-24 rounded-lg border object-cover" />
                  <Button type="button" variant="secondary" size="icon" className="absolute -top-2 -right-2 rounded-full border" aria-label={t("removePhoto", { number: i + 1 })}
                    onClick={() => setPhotos((all) => all.filter((x) => x !== url))}><X aria-hidden /></Button>
                </li>
              ))}
            </ul>
          )}
          {unread && <p role="alert" className="text-sm text-destructive">{t("badPhoto")}</p>}
          <Button type="button" size="lg" className="justify-self-start" disabled={busy || (!optional && text.trim().length < 3 && !photos.length)} onClick={make}>
            <WandSparkles aria-hidden />{busy ? t("making") : offer ? t("again") : t("make")}
          </Button>
          {error && <FormMessage state={{ error }} />}
          {offer && (
            <section aria-label={t("draft")} className="grid gap-3 rounded-lg border border-dashed p-3">
              <h4 className="font-semibold">{t("draft")}</h4>
              {offer.draft.question && <p className="rounded-lg bg-secondary p-3 text-secondary-foreground"><span className="font-semibold">{offer.draft.question}</span> {t("answer")}</p>}
              {offer.draft.photos.length > 0 && (
                <ul className="grid gap-3">
                  {offer.draft.photos.map((p) => (
                    <li key={p.photo} className="flex gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a picture from this device */}
                      <img src={offer.photos[p.photo - 1]} alt={t("photo", { number: p.photo })} className="w-2/5 max-w-64 self-start rounded-lg border" />
                      <div className="min-w-0 text-sm break-words">
                        <p>{p.what}</p>
                        {p.label && <p><span className="text-muted-foreground">{t("read")}: </span><span className="font-semibold whitespace-pre-line">{p.label}</span></p>}
                        {p.unclear && <Warning>{t("unclear")}</Warning>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {show(offer.draft)}
              <div className="flex flex-wrap gap-3">
                <Button type="button" size="lg" onClick={() => onTake(offer.draft)}>{takeLabel}</Button>
                <Button type="button" variant="outline" size="lg" onClick={() => setOffer(undefined)}>{t("discard")}</Button>
              </div>
            </section>
          )}
        </>
      )}
    </section>
  );
}

/** Lines for one block, or for the whole document when no block is named. */
export function MagicLines({ kind, planned, filled, available, onAdd, onClose }: {
  kind: ItemKind | null; planned: boolean; available: boolean;
  /** Names of the lines there are. */
  filled: () => string[];
  onAdd: (draft: AssistantDraft) => void; onClose: () => void;
}) {
  const t = useTranslations("assistant");
  const kinds = useTranslations("kinds");
  return (
    <Magic
      id={`assistant-${kind ?? "all"}`}
      title={kind ? t("titleOf", { kind: kinds(kind) }) : t("title")}
      hint={t(`hint_${kind ?? "all"}`)}
      available={available}
      ask={(said) => draftJob({ ...said, kind, planned, filled: filled().filter(Boolean).slice(0, 100).map((x) => x.slice(0, 300)) })}
      takeLabel={t("use")}
      onTake={onAdd}
      onClose={onClose}
      show={(draft) => (
        <>
          {!kind && (
            <div>
              <p className="font-medium break-words">{draft.title}</p>
              <p className="break-words">{draft.summary}</p>
              <p className="text-sm break-words text-muted-foreground">{t("translation")}: {draft.translation}</p>
              {draft.doubts.length > 0 && <Warning>{t("doubts", { list: draft.doubts.join(", ") })}</Warning>}
            </div>
          )}
          {!draft.items.length && <p>{t("nothing")}</p>}
          {itemKinds.map((k) => {
            const items = draft.items.filter((i) => i.kind === k);
            return items.length > 0 && (
              <div key={k}>
                <h5 className="border-b pb-1 text-sm font-semibold text-muted-foreground">{kinds(k)}</h5>
                <ul className="divide-y">
                  {items.map((item, i) => (
                    <li key={i} className="py-2 break-words">
                      <p className="font-medium">{item.name}{item.quantity !== null && item.quantity !== 1 && ` × ${item.quantity}`}{item.term && `, ${item.term}`}</p>
                      {item.description && <p className="text-sm whitespace-pre-line">{item.description}</p>}
                      <p className="text-sm text-muted-foreground">{item.translation}</p>
                      {k !== "warranty" && (
                        <p className="text-sm text-muted-foreground">
                          {!item.listed ? t("noPrice") : item.listed.price_cents === null ? t("notInPrice") : t("inPrice", { price: formatCents(item.listed.price_cents) })}
                        </p>
                      )}
                      {item.guess && <Warning>{t("guess")}</Warning>}
                      {item.quantity === null && k !== "service" && k !== "warranty" && <Warning>{t("noQuantity")}</Warning>}
                      {item.doubts.length > 0 && <Warning>{t("doubts", { list: item.doubts.join(", ") })}</Warning>}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {draft.missing.length > 0 && (
            <div className="text-sm">
              <p className="font-semibold">{t("missing")}</p>
              <ul className="list-disc pl-5">{draft.missing.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
        </>
      )}
    />
  );
}

/** The description of one line. */
export function MagicDescription({ id, line, planned, available, onTake, onClose }: {
  id: string; planned: boolean; available: boolean;
  line: () => { kind: ItemKind; name: string; current: string };
  onTake: (description: string) => void; onClose: () => void;
}) {
  const t = useTranslations("assistant");
  return (
    <Magic<DescriptionDraft>
      id={id}
      title={t("titleText")}
      hint={t("hint_text")}
      available={available}
      optional={line().current.trim().length >= 3}
      ask={(said) => draftDescription({ ...said, ...line(), planned })}
      takeLabel={t("replace")}
      onTake={(draft) => onTake(draft.description)}
      onClose={onClose}
      show={(draft) => (
        <div>
          <p className="break-words whitespace-pre-line">{draft.description}</p>
          <p className="mt-2 text-sm break-words whitespace-pre-line text-muted-foreground">{t("translation")}: {draft.translation}</p>
          {draft.doubts.length > 0 && <Warning>{t("doubts", { list: draft.doubts.join(", ") })}</Warning>}
        </div>
      )}
    />
  );
}
