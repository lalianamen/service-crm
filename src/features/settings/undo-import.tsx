"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { undoImport } from "@/server/import-actions";

/** Asks on the spot, because the answer may be a refusal that has to be read. */
export function UndoImport({ id, name }: { id: string; name: string }) {
  const t = useTranslations();
  const [state, action] = useActionState(undoImport, {});
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button size="sm" variant="outline" onClick={() => setAsking(true)}>{t("import.undo")}</Button>;
  return (
    <form action={action} className="grid w-full gap-2 rounded-lg border p-3">
      <input type="hidden" name="id" value={id} />
      <p className="font-semibold break-words">{t("import.undoConfirm", { name })}</p>
      <p className="text-sm text-muted-foreground">{t("import.undoHint")}</p>
      {state.error && <FormMessage state={state} />}
      <div className="flex gap-2">
        <SubmitButton variant="destructive">{t("import.undo")}</SubmitButton>
        <Button type="button" variant="outline" onClick={() => setAsking(false)}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}
