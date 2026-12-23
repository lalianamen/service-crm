/** Blocks of a document. The same four in an estimate, a job, an invoice and the price list. */
export const itemKinds = ["service", "equipment", "material", "warranty"] as const;
export type ItemKind = (typeof itemKinds)[number];

/** Things bought from a supplier. */
export const isBought = (kind: ItemKind) => kind === "equipment" || kind === "material";

/** What the customer sees of a block. In every case it stays in the total. */
export const blockShows = ["prices", "names", "hidden"] as const;
export type BlockShow = (typeof blockShows)[number];
export type Shows = Record<ItemKind, BlockShow>;

/** Reads what is stored: only what differs from "with prices" is written down. */
export function readShows(stored: unknown): Shows {
  const from = (stored ?? {}) as Partial<Record<ItemKind, unknown>>;
  const of = (kind: ItemKind) => blockShows.find((x) => x === from[kind]) ?? "prices";
  return { service: of("service"), equipment: of("equipment"), material: of("material"), warranty: of("warranty") };
}
export const storeShows = (shows: Shows) => Object.fromEntries(itemKinds.filter((k) => shows[k] !== "prices").map((k) => [k, shows[k]]));

/** Lines of the blocks that are switched on: only these are counted, shown and bought. */
export const active = <T extends { kind: ItemKind }>(items: T[], off: readonly string[]) => items.filter((i) => !off.includes(i.kind));
