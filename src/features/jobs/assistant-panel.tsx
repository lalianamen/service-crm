"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Sparkles, TriangleAlert } from "lucide-react";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatCents } from "@/domain/money";
import { itemKinds } from "@/schemas/job";
import { draftJob, type AssistantDraft } from "@/server/assistant-actions";
import type { ErrorCode } from "@/server/result";

const Warning = ({ children }: { children: string }) => (
  <p className="flex gap-1.5 text-sm text-warning-foreground"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{children}</p>
);

/** A few words in Russian become a draft in English. The person reads it first, and only then does it go into the form. */
export function AssistantPanel({ planned, onAdd }: { planned: boolean; onAdd: (draft: AssistantDraft) => void }) {
  const t = useTranslations("assistant");
  const kinds = useTranslations("kinds");
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<AssistantDraft>();
  const [error, setError] = useState<ErrorCode>();
  const [state, setState] = useState<"idle" | "busy" | "added">("idle");

  const make = async () => {
    setState("busy");
    setError(undefined);
    setDraft(undefined);
    const result = await draftJob({ text, planned }).catch(() => ({ error: "assistant_failed" as const }));
    if ("draft" in result) setDraft(result.draft);
    else setError(result.error);
    setState("idle");
  };

  return (
    <Panel title={t("title")}>
      <div className="grid gap-3">
        <Field id="assistant" label={t("label")} hint={t("hint")}>
          <Textarea id="assistant" value={text} maxLength={4000} placeholder={t("placeholder")} onChange={(e) => setText(e.target.value)} />
        </Field>
        <Button type="button" variant="outline" size="lg" className="justify-self-start" disabled={state === "busy" || text.trim().length < 3} onClick={make}>
          <Sparkles aria-hidden />{state === "busy" ? t("making") : t("make")}
        </Button>
        {error && <FormMessage state={{ error }} />}
        {state === "added" && <p role="status">{t("added")}</p>}
        {draft && (
          <section aria-label={t("draft")} className="grid gap-3 rounded-lg border border-dashed p-3">
            <h3 className="font-semibold">{t("draft")}</h3>
            <div>
              <p className="font-medium break-words">{draft.title}</p>
              <p className="break-words">{draft.summary}</p>
              <p className="text-sm break-words text-muted-foreground">{t("translation")}: {draft.translation}</p>
              {draft.doubts.length > 0 && <Warning>{t("doubts", { list: draft.doubts.join(", ") })}</Warning>}
            </div>
            {itemKinds.map((kind) => {
              const items = draft.items.filter((i) => i.kind === kind);
              return items.length > 0 && (
                <div key={kind}>
                  <h4 className="border-b pb-1 text-sm font-semibold text-muted-foreground">{kinds(kind)}</h4>
                  <ul className="divide-y">
                    {items.map((item, i) => (
                      <li key={i} className="py-2 break-words">
                        <p className="font-medium">{item.name}{item.quantity !== null && item.quantity !== 1 && ` × ${item.quantity}`}</p>
                        {item.description && <p className="text-sm">{item.description}</p>}
                        <p className="text-sm text-muted-foreground">{item.translation}</p>
                        <p className="text-sm text-muted-foreground">
                          {!item.listed ? t("noPrice") : item.listed.price_cents === null ? t("notInPrice") : t("inPrice", { price: formatCents(item.listed.price_cents) })}
                        </p>
                        {item.quantity === null && kind !== "service" && <Warning>{t("noQuantity")}</Warning>}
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
            <div className="flex flex-wrap gap-3">
              <Button type="button" size="lg" onClick={() => { onAdd(draft); setDraft(undefined); setText(""); setState("added"); }}>{t("use")}</Button>
              <Button type="button" variant="outline" size="lg" onClick={() => setDraft(undefined)}>{t("discard")}</Button>
            </div>
          </section>
        )}
      </div>
    </Panel>
  );
}
