import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AuthForm } from "@/features/auth/auth-form";
import { BackToLogin } from "@/features/auth/back-to-login";
import { requestPasswordReset } from "@/server/auth-actions";

export default async function ForgotPasswordPage() {
  const t = await getTranslations("auth");
  return (
    <>
      <BackToLogin />
      <h1 className="text-2xl font-semibold">{t("resetTitle")}</h1>
      <p className="text-muted-foreground">{t("resetHint")}</p>
      <AuthForm action={requestPasswordReset} fields={["email"]} submit="sendLink" />
      <Link href="/login" className="text-primary underline underline-offset-4">
        {t("login")}
      </Link>
    </>
  );
}
