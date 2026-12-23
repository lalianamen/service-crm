import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthForm } from "@/features/auth/auth-form";
import { BackToLogin } from "@/features/auth/back-to-login";
import { GoogleButton, OrDivider } from "@/features/auth/google-button";
import { env } from "@/lib/env";
import { safeNext, withNext } from "@/lib/paths";
import { signup } from "@/server/auth-actions";
import { getUser } from "@/server/context";
import { maySignUp } from "@/server/invitations";
import { googleError } from "@/server/sign-in-methods";

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const query = await searchParams;
  const next = safeNext(query.next);
  const setup = typeof query.setup === "string" ? query.setup : undefined;
  if (await getUser()) redirect(next);
  const t = await getTranslations("auth");
  const open = await maySignUp(next, setup);
  return (
    <>
      <BackToLogin href={withNext("/login", next)} />
      <h1 className="text-2xl font-semibold">{t("signupTitle")}</h1>
      {open ? (
        <>
          {env.google && (
            <>
              <GoogleButton next={next} setup={setup} error={googleError(query.error)} />
              <OrDivider />
            </>
          )}
          <AuthForm
            action={signup}
            fields={["name", "email", "newPassword"]}
            submit="signup"
            next={next}
            hidden={setup ? { setup } : undefined}
          />
        </>
      ) : (
        <p className="text-muted-foreground">{t("signupClosed")}</p>
      )}
      <p>
        {t("haveAccount")}{" "}
        <Link href={withNext("/login", next)} className="text-primary underline underline-offset-4">
          {t("login")}
        </Link>
      </p>
    </>
  );
}
