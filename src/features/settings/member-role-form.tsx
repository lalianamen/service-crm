"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { updateMember } from "@/server/company-actions";
import type { Role } from "@/server/context";

export function MemberRoleForm({ id, role, name }: { id: string; role: Role; name: string }) {
  const t = useTranslations();
  const [state, action] = useActionState(updateMember, {});
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="id" value={id} />
      <div className="flex gap-2">
        <NativeSelect key={role} name="role" defaultValue={role} aria-label={`${t("team.role")}: ${name}`} className="flex-1">
          {(["owner", "office", "technician"] as const).map((r) => (
            <NativeSelectOption key={r} value={r}>
              {t(`roles.${r}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <SubmitButton variant="outline">{t("team.change")}</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
