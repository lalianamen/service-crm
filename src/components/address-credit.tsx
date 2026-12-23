import { useTranslations } from "next-intl";

/** The free plan of the address directory asks for these links. */
export function AddressCredit() {
  const t = useTranslations("addressSearch");
  const link = "underline underline-offset-2";
  return (
    <p className="mt-3 text-xs text-muted-foreground">
      {t("credit")}{" "}
      <a href="https://www.geoapify.com/" target="_blank" className={link}>Powered by Geoapify</a>,{" "}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" className={link}>© OpenStreetMap contributors</a>
    </p>
  );
}
