import { getTranslations } from "next-intl/server";
import { ConfirmAction } from "@/components/confirm-action";
import { PageHeader, Panel } from "@/components/panel";
import { HistoryList } from "@/features/customers/history-list";
import { CredentialForm } from "@/features/settings/credential-form";
import { requireCompany } from "@/server/context";
import { deleteCredential } from "@/server/credential-actions";
import { getCredential, getCredentials } from "@/server/credentials";
import { getHistory } from "@/server/customers";

export default async function CredentialPage({ params }: PageProps<"/settings/licenses/[id]">) {
  const credential = await getCredential((await params).id);
  const [{ company }, { owners }, history, t] = await Promise.all([requireCompany(), getCredentials(), getHistory({ type: "credential", id: credential.id }), getTranslations()]);
  const owner = owners.find((o) => o.id === (credential.issuer_id ?? credential.member_id));
  const name = credential.name || t(`credentials.kinds.${credential.kind}`);
  return (
    <>
      <PageHeader title={name} />
      <div className="grid gap-4">
        <Panel title={owner?.name}><CredentialForm key={credential.updated_at} kind={credential.kind} credential={credential} /></Panel>
        <Panel title={t("customers.history")}><HistoryList events={history} timezone={company.timezone} /></Panel>
        <div><ConfirmAction label={t("common.delete")} title={t("credentials.deleteTitle", { name })} hint={t("credentials.deleteHint")} fields={{ id: credential.id }} action={deleteCredential} /></div>
      </div>
    </>
  );
}
