import { getTranslations } from "next-intl/server";
import { AuthForm } from "@/features/auth/auth-form";
import { BackToLogin } from "@/features/auth/back-to-login";
import { setPassword } from "@/server/auth-actions";

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  const t = await getTranslations("auth");
  return (
    <>
      <BackToLogin />
      <h1 className="text-2xl font-semibold">{t("newPasswordTitle")}</h1>
      <AuthForm action={setPassword} fields={["newPassword"]} submit="setPassword" hidden={{ token: String(token ?? "") }} />
    </>
  );
}
