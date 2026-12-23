import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";

/** "Back" of the pages around signing in. */
export async function BackToLogin({ href = "/login" }: { href?: string }) {
  const t = await getTranslations("common");
  return (
    <Link href={href} className="-mt-2 flex min-h-11 items-center gap-2 justify-self-start rounded-lg pr-3 font-medium text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <ArrowLeft className="size-5" aria-hidden />
      {t("back")}
    </Link>
  );
}
