import { getTranslations } from "next-intl/server";
import { AuthForm } from "@/features/auth/auth-form";
import { BackToLogin } from "@/features/auth/back-to-login";
import { safeNext, withNext } from "@/lib/paths";
import { loginWithCode } from "@/server/auth-actions";

export default async function LoginCodePage({ searchParams }: PageProps<"/login/code">) {
  const next = safeNext((await searchParams).next);
  const t = await getTranslations("auth");
  return (
    <>
      <BackToLogin href={withNext("/login", next)} />
      <h1 className="text-2xl font-semibold">{t("codeTitle")}</h1>
      <AuthForm action={loginWithCode} fields={["code"]} submit="login" next={next} />
    </>
  );
}
