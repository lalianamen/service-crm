import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";

const tones = {
  draft: "bg-muted text-muted-foreground",
  sent: "bg-secondary text-secondary-foreground",
  approved: "bg-success text-success-foreground",
  declined: "bg-muted text-muted-foreground",
};
export type EstimateState = keyof typeof tones;
export const stateOf = (e: { outcome: string; sent: boolean }): EstimateState => (e.outcome === "won" ? "approved" : e.outcome === "lost" ? "declined" : e.sent ? "sent" : "draft");

export function EstimateBadge({ status }: { status: EstimateState }) {
  const t = useTranslations("estimates.statuses");
  return <Badge className={tones[status]}>{t(status)}</Badge>;
}
