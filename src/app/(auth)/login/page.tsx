import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthForm } from "@/features/auth/auth-form";
import { safeNext, withNext } from "@/lib/paths";
import { login } from "@/server/auth-actions";
import { getUser } from "@/server/context";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const query = await searchParams;
  const next = safeNext(query.next);
  if (await getUser()) redirect(next);
  const t = await getTranslations("auth");
  return (
    <>
      <h1 className="text-2xl font-semibold">{t("loginTitle")}</h1>
      <AuthForm
        action={login}
        fields={["email", "password"]}
        submit="login"
        next={next}
        initialError={query.error === "link_expired" ? "link_expired" : undefined}
      />
      <Link href="/forgot-password" className="text-primary underline underline-offset-4">
        {t("forgot")}
      </Link>
      <p>
        {t("noAccount")}{" "}
        <Link href={withNext("/signup", next)} className="text-primary underline underline-offset-4">
          {t("signup")}
        </Link>
      </p>
    </>
  );
}
