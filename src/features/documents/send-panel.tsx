"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { MessageSquare, Share2 } from "lucide-react";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { makeLink, sendByEmail } from "@/server/send-actions";

/** Two ways out: a letter with the PDF, or a link to pass on by message. The address is in sight before the press. */
export function SendPanel({ kind, id, email, phone, mailOn }: { kind: "invoice" | "estimate"; id: string; email: string; phone: string; mailOn: boolean }) {
  const t = useTranslations("send");
  const [mail, sendMail] = useActionState(sendByEmail, {});
  const [link, getLink] = useActionState(makeLink, {});
  const [copied, setCopied] = useState(false);
  const fields = (
    <>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
    </>
  );
  return (
    <div className="grid gap-5">
      <form action={getLink} className="grid gap-2">
        {fields}
        {link.link ? (
          <div role="status" className="grid gap-3 rounded-lg bg-secondary p-3 text-secondary-foreground">
            <p>{t("linkReady")}</p>
            <Input readOnly value={link.link} aria-label={t("link")} onFocus={(e) => e.target.select()} />
            <div className="flex flex-wrap gap-2">
              <a href={`sms:${phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(link.text!)}`} className={buttonClass()}><MessageSquare aria-hidden />{t("sms")}</a>
              <Button
                type="button"
                variant="outline"
                className="text-foreground"
                onClick={async () => {
                  // a closed menu of sharing is not an error
                  if (navigator.share) await navigator.share({ text: link.text! }).catch(() => {});
                  else {
                    await navigator.clipboard.writeText(link.text!);
                    setCopied(true);
                  }
                }}
              >
                <Share2 aria-hidden />
                {copied ? t("copied") : t("share")}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("linkHint")}</p>
            <SubmitButton>{t("makeLink")}</SubmitButton>
          </>
        )}
        {link.error && <FormMessage state={link} />}
      </form>
      <form action={sendMail} className="grid gap-3 border-t pt-4">
        {fields}
        <Field id="to" label={t("to")} hint={mailOn ? t("emailHint") : t("mailOff")}>
          <Input id="to" name="to" type="email" required defaultValue={mail.sent ?? email} disabled={!mailOn} autoComplete="off" />
        </Field>
        {mail.sent ? <p role="status" className="rounded-lg bg-secondary px-3 py-2 break-words text-secondary-foreground">{t("sent", { to: mail.sent })}</p> : mail.error && <FormMessage state={mail} />}
        <SubmitButton variant="outline" disabled={!mailOn}>{t("email")}</SubmitButton>
      </form>
    </div>
  );
}
