import { getTranslations } from "next-intl/server";
import { PageHeader, Panel } from "@/components/panel";
import { GoogleForm } from "@/features/settings/google-form";
import { TwoFactorDisable, TwoFactorSetup } from "@/features/settings/two-factor-form";
import { env } from "@/lib/env";
import { requireCompany } from "@/server/context";
import { getSignInMethods, googleError } from "@/server/sign-in-methods";

export default async function SecurityPage({ searchParams }: PageProps<"/settings/security">) {
  const { user } = await requireCompany();
  const [t, methods, query] = await Promise.all([getTranslations("security"), getSignInMethods(), searchParams]);
  const connected = methods.googleId !== null;
  return (
    <>
      <PageHeader title={t("title")} />
      <div className="grid max-w-xl gap-4">
        {!methods.password ? (
          <Panel title="Google">
            <p>{t("googleOnly", { email: user.email })}</p>
            <a
              href="https://myaccount.google.com/signinoptions/two-step-verification"
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-block text-primary underline underline-offset-4"
            >
              {t("googleTwoStep")}
            </a>
          </Panel>
        ) : (
          <>
            {(env.google || connected) && (
              <Panel title="Google">
                <GoogleForm key={String(connected)} connected={connected} error={googleError(query.error)} />
              </Panel>
            )}
            <Panel title={t("twoFactor")}>{user.twoFactor ? <TwoFactorDisable /> : <TwoFactorSetup />}</Panel>
          </>
        )}
      </div>
    </>
  );
}
