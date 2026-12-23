"use client";

import { startTransition, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { formatPhone } from "@/lib/phone";
import { lineLanguages } from "@/schemas/call";
import { saveLine } from "@/server/call-actions";
import type { PhoneLine } from "@/server/calls";

export function LineForm({ line }: { line: PhoneLine | null }) {
  const t = useTranslations("phone");
  const [state, action, pending] = useActionState(saveLine, {});
  const [mode, setMode] = useState(line?.mode ?? "forward");
  const id = (name: string) => `${name}-${line?.id ?? "new"}`;
  return (
    <form
      data-guard
      // a refusal must not empty the form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        startTransition(() => action(form));
      }}
      className="grid gap-4 md:grid-cols-2"
    >
      <input type="hidden" name="id" value={line?.id ?? ""} />
      <Field id={id("number")} label={t("number")} hint={t("numberHint")}><Input id={id("number")} name="number" type="tel" required defaultValue={line ? formatPhone(line.number) : ""} /></Field>
      <Field id={id("language")} label={t("language")}>
        <NativeSelect id={id("language")} name="language" className="w-full" defaultValue={line?.language ?? "en"}>
          {lineLanguages.map((x) => <Option key={x} value={x}>{t(`languages.${x}`)}</Option>)}
        </NativeSelect>
      </Field>
      <Field id={id("mode")} label={t("mode")}>
        <NativeSelect id={id("mode")} name="mode" className="w-full" value={mode} onChange={(e) => setMode(e.target.value)}>
          <Option value="forward">{t("forward")}</Option>
          <Option value="assistant">{t("assistant")}</Option>
        </NativeSelect>
      </Field>
      <Field id={id("forward")} label={t("forwardTo")} hint={t(mode === "forward" ? "forwardHint" : "transferHint")}>
        <Input id={id("forward")} name="forward_to" type="tel" required={mode === "forward"} defaultValue={line?.forward_to ? formatPhone(line.forward_to) : ""} />
      </Field>
      <Field id={id("about")} label={t("about")} hint={t("aboutHint")} className="md:col-span-2"><Textarea id={id("about")} name="about" maxLength={4000} defaultValue={line?.about} /></Field>
      <div className="grid gap-3 md:col-span-2">
        {!pending && <FormMessage state={state} />}
        <SubmitButton disabled={pending} className="justify-self-start">{t(line ? "save" : "add")}</SubmitButton>
      </div>
    </form>
  );
}
