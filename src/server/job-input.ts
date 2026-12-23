import "server-only";
import { itemKinds, readShows } from "@/domain/blocks";
import { centsToInput } from "@/domain/money";
import { toLocalInput } from "@/lib/time";
import { emptyOption, type ItemInput, type JobInput } from "@/schemas/job";
import type { Job } from "./jobs";
import type { Listed } from "./price";

type Item = Omit<Job["items"][number], "id" | "parent_id" | "children" | "picked_at"> & {
  id?: string;
  children: { id?: string; name: string; quantity: number; price_cents: number; taxable: boolean }[];
};

export const offOf = (stored: string[]) => itemKinds.filter((k) => stored.includes(k));
const price = (cents: number | null) => (cents ? centsToInput(cents) : "");

/** Lines the way the form holds them. `listed` is the price list now; an item removed from it can be offered again. */
export const itemsToInput = (items: Item[], listed: Listed, keepIds: boolean): ItemInput[] =>
  items.map((item) => {
    // new work buys where it is cheapest today; an existing job keeps what was chosen
    const cheapest = keepIds || !item.price_item_id ? undefined : listed[item.price_item_id]?.suppliers[0];
    return {
    id: (keepIds && item.id) || null,
    kind: item.kind,
    name: item.name,
    description: item.description,
    quantity: String(item.quantity),
    unit: item.unit,
    price: price(item.price_cents),
    cost: centsToInput(cheapest?.cost_cents ?? item.cost_cents),
    taxable: item.taxable,
    supplier: cheapest?.supplier ?? item.supplier,
    price_item_id: item.price_item_id && item.price_item_id in listed ? item.price_item_id : null,
    save_to_price: false,
    children: item.children.map((c) => ({ id: (keepIds && c.id) || null, name: c.name, quantity: String(c.quantity), price: price(c.price_cents), taxable: c.taxable })),
    };
  });

/** Fills the form from a job: to edit it, to make the same one again, or to come back under warranty. */
export function jobToInput(job: Job, listed: Listed, timezone: string, use: "edit" | "copy" | "callback"): JobInput {
  const edit = use === "edit";
  const callback = use === "callback";
  const time = (iso: string | null) => (edit && iso ? toLocalInput(iso, timezone) : "");
  return {
    customer_id: job.customer_id,
    new_customer: null,
    title: job.title,
    work_mode: job.work_mode,
    place: { street: job.street, unit: job.unit, city: job.city, state: job.state || "CA", zip: job.zip, note: job.address_note },
    scheduled: time(job.scheduled_start),
    minutes: edit && job.scheduled_start && job.scheduled_end ? String(Math.round((Date.parse(job.scheduled_end) - Date.parse(job.scheduled_start)) / 60_000)) : "",
    completed: job.status === "completed" ? time(job.completed_at) : "",
    paid: "",
    estimate: null,
    note: edit ? job.note : "",
    summary: edit ? job.summary : "",
    source: job.source,
    job_type: job.job_type,
    tags: job.tags.join(", "),
    asset_id: job.asset?.id ?? null,
    new_asset: null,
    callback_of: callback ? job.id : edit ? job.callback_of : null,
    assignees: job.assignees.map((a) => a.user_id),
    // work under warranty is free, so nothing is charged again by accident
    options: [
      callback
        ? emptyOption(job.tax_rate)
        : {
            id: null, name: "", items: itemsToInput(job.items, listed, edit), off: offOf(job.blocks_off),
            discount_type: job.discount_type, discount: job.discount_value ? centsToInput(job.discount_value) : "", tax_rate: String(job.tax_rate),
          },
    ],
    show: readShows(job.block_show),
  };
}
