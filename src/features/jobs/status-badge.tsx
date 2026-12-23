import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { JobStatus, WorkMode } from "@/lib/database.types";

const tones: Record<JobStatus, string> = {
  unscheduled: "bg-warning text-warning-foreground",
  scheduled: "bg-secondary text-secondary-foreground",
  on_my_way: "bg-primary text-primary-foreground",
  in_progress: "bg-primary text-primary-foreground",
  completed: "bg-success text-success-foreground",
  canceled: "bg-muted text-muted-foreground",
};

export function StatusBadge({ status, mode = "field" }: { status: JobStatus; mode?: WorkMode }) {
  const t = useTranslations("statuses");
  return <Badge className={tones[status]}>{t(status === "on_my_way" && mode === "shop" ? "received" : status)}</Badge>;
}
