import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { formatCents } from "@/domain/money";
import type { PayStatus } from "@/schemas/document";

const tones: Record<PayStatus | "void", string> = {
  not_invoiced: "bg-muted text-muted-foreground",
  unpaid: "bg-warning text-warning-foreground",
  partial: "bg-warning text-warning-foreground",
  overdue: "bg-destructive/10 text-destructive",
  paid: "bg-success text-success-foreground",
  void: "bg-muted text-muted-foreground",
};

/** Whether the money came. Shown apart from the steps of the job. */
export function PayBadge({ status, balance }: { status: PayStatus | "void"; balance?: number }) {
  const t = useTranslations("payStatuses");
  const owed = balance && status !== "paid" && status !== "not_invoiced" && status !== "void";
  return <Badge className={tones[status]}>{t(status)}{owed ? ` ${formatCents(balance)}` : ""}</Badge>;
}
