import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader, Panel } from "@/components/panel";
import { CredentialForm } from "@/features/settings/credential-form";
import { credentialKinds } from "@/schemas/credential";
import { getCredentials } from "@/server/credentials";

/** ?kind= what it is · ?for= the company or the person it belongs to */
export default async function NewCredentialPage({ searchParams }: PageProps<"/settings/licenses/new">) {
  const { kind: asked, for: owner } = await searchParams;
  const { owners } = await getCredentials();
  const kind = credentialKinds.find((k) => k === asked);
  const whose = owners.find((o) => o.id === owner);
  if (!kind || !whose || whose.person !== (kind === "certificate")) notFound();
  const t = await getTranslations("credentials");
  return (
    <>
      <PageHeader title={t(`add.${kind}`)} />
      <Panel title={whose.name}><CredentialForm kind={kind} owner={whose.id} requestId={randomUUID()} /></Panel>
    </>
  );
}
