import { getTranslations } from "next-intl/server";
import { Panel } from "@/components/panel";
import { itemKinds, readShows, type ItemKind } from "@/domain/blocks";
import { formatCents } from "@/domain/money";
import type { Snapshot } from "@/schemas/document";
import { ShowSelect } from "./show-select";
import { PARTIAL, shownSum } from "./words";

/** Chosen right before printing or sending: which blocks the customer sees, and with prices or without. */
export async function ShowPanel({ of, id, shows: stored, kinds, snapshot }: { of: "estimates" | "jobs"; id: string; shows: unknown; kinds: ItemKind[]; snapshot: Snapshot }) {
  const t = await getTranslations("blocks");
  const shows = readShows(stored);
  if (!kinds.length) return null;
  return (
    <Panel title={t("seen")}>
      <div className="divide-y">
        {itemKinds.filter((k) => kinds.includes(k)).map((kind) => <ShowSelect key={kind} of={of} id={id} kind={kind} show={shows[kind]} />)}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{t("seenHint")}</p>
      {snapshot.options.map((option, n) => option.partial && (
        <p key={option.id} role="status" className="mt-3 rounded-lg bg-warning p-3 text-sm text-warning-foreground">
          {snapshot.options.length > 1 && <strong>{option.name || `Option ${n + 1}`}. </strong>}
          {t("partial", { total: formatCents(option.total), shown: formatCents(shownSum(option)), note: PARTIAL })}
        </p>
      ))}
    </Panel>
  );
}
