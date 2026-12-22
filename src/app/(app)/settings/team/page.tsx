import { getFormatter, getTranslations } from "next-intl/server";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { InviteForm } from "@/features/settings/invite-form";
import { MemberRoleForm } from "@/features/settings/member-role-form";
import { removeMember, revokeInvitation } from "@/server/company-actions";
import { requireCompany } from "@/server/context";

export default async function TeamPage() {
  const { supabase, company, user } = await requireCompany(["owner"]);
  const [members, invitations] = await Promise.all([
    supabase.from("memberships").select("*").eq("company_id", company.id).is("deleted_at", null).order("created_at"),
    supabase
      .from("invitations")
      .select("id, role, label, expires_at")
      .eq("company_id", company.id)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
  ]);
  if (members.error) throw members.error;
  if (invitations.error) throw invitations.error;
  const t = await getTranslations();
  const format = await getFormatter();
  return (
    <>
      <PageHeader title={t("team.title")} />
      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <ul className="divide-y rounded-xl border bg-card">
          {members.data.map((m) => {
            const name = m.display_name || m.email;
            return (
              <li key={m.id} className="grid gap-3 p-4">
                <div className="min-w-0 break-words">
                  <span className="font-semibold">{name}</span>
                  {m.user_id === user.id && <span className="text-muted-foreground"> ({t("team.you")})</span>}
                  <span className="block text-sm text-muted-foreground">{m.email}</span>
                </div>
                <MemberRoleForm id={m.id} role={m.role} name={name} />
                {m.user_id !== user.id && (
                  <div>
                    <ConfirmAction
                      label={t("team.remove")}
                      title={t("team.removeConfirm", { name })}
                      hint={t("team.removeHint")}
                      fields={{ id: m.id }}
                      action={removeMember}
                      size="sm"
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <div className="grid gap-4">
          <Panel title={t("team.invite")}>
            <InviteForm />
          </Panel>
          {invitations.data.length > 0 && (
            <Panel title={t("team.pending")}>
              <ul className="divide-y">
                {invitations.data.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 break-words">
                      {i.label || t("team.noLabel")}
                      <span className="block text-sm text-muted-foreground">
                        {t(`roles.${i.role}`)}, {t("team.expires", { date: format.dateTime(new Date(i.expires_at), { day: "numeric", month: "long", timeZone: company.timezone }) })}
                      </span>
                    </span>
                    <form action={revokeInvitation}>
                      <input type="hidden" name="id" value={i.id} />
                      <SubmitButton variant="outline" size="sm">{t("team.revoke")}</SubmitButton>
                    </form>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
