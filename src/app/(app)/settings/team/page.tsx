import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { InviteForm } from "@/features/settings/invite-form";
import { MemberRoleForm } from "@/features/settings/member-role-form";
import { removeMember, revokeInvitation } from "@/server/company-actions";
import { requireCompany } from "@/server/context";

export default async function TeamPage() {
  const { db, company, user } = await requireCompany(["owner"]);
  const { rows, certificates, invitations } = await db(async (q) => ({
    certificates: await q.selectFrom("credentials").select(["id", "member_id", "name", "class", "paper_number"]).where("company_id", "=", company.id).where("member_id", "is not", null).where("deleted_at", "is", null).orderBy("created_at").execute(),
    rows: await q
      .selectFrom("memberships")
      .selectAll()
      .where("company_id", "=", company.id)
      .where("deleted_at", "is", null)
      .orderBy("created_at")
      .execute(),
    invitations: await q
      .selectFrom("invitations")
      .select(["id", "role", "label", "expires_at"])
      .where("company_id", "=", company.id)
      .where("accepted_at", "is", null)
      .where("revoked_at", "is", null)
      .where("expires_at", ">", new Date().toISOString())
      .orderBy("created_at", "desc")
      .execute(),
  }));
  const members = rows.map((m) => ({ ...m, certificates: certificates.filter((c) => c.member_id === m.id) }));
  const t = await getTranslations();
  const format = await getFormatter();
  return (
    <>
      <PageHeader title={t("team.title")} />
      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <ul className="divide-y rounded-xl border bg-card">
          {members.map((m) => {
            const name = m.display_name || m.email;
            return (
              <li key={m.id} className="grid gap-3 p-4">
                <div className="min-w-0 break-words">
                  <span className="font-semibold">{name}</span>
                  {m.user_id === user.id && <span className="text-muted-foreground"> ({t("team.you")})</span>}
                  <span className="block text-sm text-muted-foreground">{m.email}</span>
                </div>
                <p className="text-sm">
                  {m.certificates.map((c) => <span key={c.id} className="block break-words">{[c.name, c.class, c.paper_number && `№${c.paper_number}`].filter(Boolean).join(", ")}</span>)}
                  <Link href={m.certificates.length ? "/settings/licenses" : `/settings/licenses/new?kind=certificate&for=${m.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
                    {t(m.certificates.length ? "credentials.certificates" : "credentials.add.certificate")}
                  </Link>
                </p>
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
          {invitations.length > 0 && (
            <Panel title={t("team.pending")}>
              <ul className="divide-y">
                {invitations.map((i) => (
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
