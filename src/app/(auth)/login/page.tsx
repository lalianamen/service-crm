import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthForm } from "@/features/auth/auth-form";
import { GoogleButton, OrDivider } from "@/features/auth/google-button";
import { ClearDrafts } from "@/features/jobs/clear-drafts";
import { env } from "@/lib/env";
import { safeNext, withNext } from "@/lib/paths";
import { login } from "@/server/auth-actions";
import { getUser } from "@/server/context";
import { maySignUp } from "@/server/invitations";
import { googleError } from "@/server/sign-in-methods";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const query = await searchParams;
  const next = safeNext(query.next);
  if (await getUser()) redirect(next);
  const t = await getTranslations("auth");
  return (
    <>
      {/* the next person at this device must not see an unsaved job of the last one */}
      <ClearDrafts />
      <h1 className="text-2xl font-semibold">{t("loginTitle")}</h1>
      {query.notice === "password_changed" && (
        <p role="status" className="rounded-lg bg-secondary px-3 py-2 text-secondary-foreground">{t("passwordChanged")}</p>
      )}
      {env.google && (
        <>
          <GoogleButton next={next} error={googleError(query.error)} />
          <OrDivider />
        </>
      )}
      <AuthForm action={login} fields={["email", "password"]} submit="login" next={next} />
      {env.smtpUrl && (
        <Link href="/forgot-password" className="text-primary underline underline-offset-4">
          {t("forgot")}
        </Link>
      )}
      {(await maySignUp(next, null)) && (
        <p>
          {t("noAccount")}{" "}
          <Link href={withNext("/signup", next)} className="text-primary underline underline-offset-4">
            {t("signup")}
          </Link>
        </p>
      )}
    </>
  );
}
