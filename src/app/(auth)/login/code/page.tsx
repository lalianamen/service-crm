import { getTranslations } from "next-intl/server";
import { AuthForm } from "@/features/auth/auth-form";
import { safeNext } from "@/lib/paths";
import { loginWithCode } from "@/server/auth-actions";

export default async function LoginCodePage({ searchParams }: PageProps<"/login/code">) {
  const t = await getTranslations("auth");
  return (
    <>
      <h1 className="text-2xl font-semibold">{t("codeTitle")}</h1>
      <AuthForm action={loginWithCode} fields={["code"]} submit="login" next={safeNext((await searchParams).next)} />
    </>
  );
}
