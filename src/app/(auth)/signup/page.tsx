import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthForm } from "@/features/auth/auth-form";
import { safeNext, withNext } from "@/lib/paths";
import { signup } from "@/server/auth-actions";
import { getUser } from "@/server/context";

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const next = safeNext((await searchParams).next);
  if (await getUser()) redirect(next);
  const t = await getTranslations("auth");
  return (
    <>
      <h1 className="text-2xl font-semibold">{t("signupTitle")}</h1>
      <AuthForm action={signup} fields={["name", "email", "newPassword"]} submit="signup" next={next} />
      <p>
        {t("haveAccount")}{" "}
        <Link href={withNext("/login", next)} className="text-primary underline underline-offset-4">
          {t("login")}
        </Link>
      </p>
    </>
  );
}
