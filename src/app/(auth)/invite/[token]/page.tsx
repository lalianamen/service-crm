import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { AcceptForm } from "@/features/auth/accept-form";
import { GoogleButton } from "@/features/auth/google-button";
import { env } from "@/lib/env";
import { withNext } from "@/lib/paths";
import { getUser } from "@/server/context";
import { previewInvitation } from "@/server/invitations";

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const invitation = await previewInvitation(token);
  const t = await getTranslations();
  if (!invitation)
    return (
      <>
        <h1 className="text-2xl font-semibold">{t("invite.invalid")}</h1>
        <p className="text-muted-foreground">{t("invite.invalidHint")}</p>
        <Link href="/" className={buttonClass({ variant: "outline" })}>
          {t("invite.home")}
        </Link>
      </>
    );
  const user = await getUser();
  const here = `/invite/${token}`;
  return (
    <>
      <h1 className="text-2xl font-semibold break-words">{t("invite.title", { company: invitation.company_name })}</h1>
      <p>
        {t("invite.role", { role: t(`roles.${invitation.role}`) })}
        <span className="block text-muted-foreground">{t(`roleHints.${invitation.role}`)}</span>
      </p>
      {user ? (
        <>
          <p className="text-sm text-muted-foreground">{t("auth.signedInAs", { email: user.email })}</p>
          <AcceptForm token={token} />
        </>
      ) : (
        <>
          <p>{t("invite.needAccount")}</p>
          {env.google && <GoogleButton next={here} />}
          <Link href={withNext("/signup", here)} className={buttonClass({ size: "lg" })}>
            {t("auth.signup")}
          </Link>
          <Link href={withNext("/login", here)} className={buttonClass({ size: "lg", variant: "outline" })}>
            {t("auth.login")}
          </Link>
        </>
      )}
    </>
  );
}
