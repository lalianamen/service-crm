import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthForm } from "@/features/auth/auth-form";
import { replaceTemporaryPassword } from "@/server/auth-actions";
import { getSession } from "@/server/context";

/** The only page a person with a temporary password can open. */
export default async function NewPasswordPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.user.temporaryPasswordUntil) redirect("/");
  const t = await getTranslations("auth");
  return (
    <>
      <h1 className="text-2xl font-semibold">{t("ownPasswordTitle")}</h1>
      <p className="text-muted-foreground">{t("ownPasswordHint")}</p>
      <AuthForm
        action={replaceTemporaryPassword}
        fields={["newPassword", "repeatPassword"]}
        submit="setPassword"
        username={session.user.email}
      />
    </>
  );
}
