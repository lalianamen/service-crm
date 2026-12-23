import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The first column is a name, the others are numbers. */
export function Table({ head, rows, foot }: { head: string[]; rows: ReactNode[][]; foot?: ReactNode[] }) {
  const cell = (i: number) => cn("px-2 py-2 align-top first:pl-0 last:pr-0", i > 0 && "text-right tabular-nums");
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b text-muted-foreground">
          <tr>{head.map((h, i) => <th key={h} scope="col" className={cn(cell(i), "font-medium", i === 0 && "text-left")}>{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y">{rows.map((row, r) => <tr key={r}>{row.map((value, i) => <td key={i} className={cn(cell(i), i === 0 && "min-w-32 break-words")}>{value}</td>)}</tr>)}</tbody>
        {foot && <tfoot className="border-t font-semibold"><tr>{foot.map((value, i) => <td key={i} className={cell(i)}>{value}</td>)}</tr></tfoot>}
      </table>
    </div>
  );
}
