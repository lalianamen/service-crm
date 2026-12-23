"use client";

import { useTranslations } from "next-intl";
import { NativeSelect, NativeSelectOption as Option } from "@/components/ui/native-select";
import { blockShows, type BlockShow, type ItemKind } from "@/domain/blocks";
import { setBlockShow } from "@/server/block-actions";

/** Applies at once: the document next to it is drawn again. */
export function ShowSelect({ of, id, kind, show }: { of: "estimates" | "jobs"; id: string; kind: ItemKind; show: BlockShow }) {
  const t = useTranslations();
  const name = `show-${kind}`;
  return (
    <form action={setBlockShow} className="flex min-h-12 items-center justify-between gap-3">
      <input type="hidden" name="of" value={of} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      <label htmlFor={name}>{t(`kinds.${kind}`)}</label>
      <NativeSelect key={show} id={name} name="show" defaultValue={show} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {blockShows.map((x) => <Option key={x} value={x}>{t(`blocks.${x}`)}</Option>)}
      </NativeSelect>
    </form>
  );
}
