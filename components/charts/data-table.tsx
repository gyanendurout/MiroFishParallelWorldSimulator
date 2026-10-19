"use client";

import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";
import { useState } from "react";

import type { TableColumn, TableRow } from "@/components/shared/table-format";
import { cn } from "@/lib/utils";

import { sortRows, type SortDirection } from "./transforms";

export type ChartTable = Readonly<{
  caption: string;
  columns: readonly TableColumn[];
  rows: readonly TableRow[];
}>;
type SortState = Readonly<{ key: string; direction: SortDirection }> | null;

function SortIcon({ direction }: { readonly direction: SortDirection | null }) {
  if (direction === "ascending") return <ArrowUpIcon aria-hidden className="size-3.5 shrink-0" />;
  if (direction === "descending")
    return <ArrowDownIcon aria-hidden className="size-3.5 shrink-0" />;
  return <ArrowUpDownIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />;
}

type HeaderProps = Readonly<{
  column: TableColumn;
  sort: SortState;
  onSort: (key: string) => void;
}>;

function SortableHeader({ column, sort, onSort }: HeaderProps) {
  const direction = sort?.key === column.key ? sort.direction : null;
  return (
    <th scope="col" aria-sort={direction ?? "none"} className="p-0">
      <button
        type="button"
        onClick={() => onSort(column.key)}
        className={cn(
          "inline-flex min-h-10 w-full cursor-pointer items-center gap-1.5 px-3 py-2 font-semibold whitespace-nowrap -outline-offset-2 hover:bg-accent",
          column.numeric ? "justify-end" : "justify-start",
        )}
      >
        {column.label}
        <SortIcon direction={direction} />
      </button>
    </th>
  );
}

/** The table twin of every chart (UI §7.4): caption, sortable headers with aria-sort, tabular numbers. */
export function DataTable({ table }: { readonly table: ChartTable }) {
  const [sort, setSort] = useState<SortState>(null);
  const rows = sort ? sortRows(table.rows, sort.key, sort.direction) : table.rows;
  const toggle = (key: string) =>
    setSort((current) => ({
      key,
      direction:
        current?.key === key && current.direction === "ascending" ? "descending" : "ascending",
    }));
  return (
    <div className="max-h-80 overflow-auto rounded-md border border-border">
      <table className="w-full text-sm tabular-nums">
        <caption className="px-3 py-2 text-left text-xs text-muted-foreground">
          {table.caption}
        </caption>
        <thead className="sticky top-0 z-(--z-sticky) bg-muted">
          <tr>
            {table.columns.map((column) => (
              <SortableHeader key={column.key} column={column} sort={sort} onSort={toggle} />
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t border-border">
              {table.columns.map((column) => (
                <td key={column.key} className={cn("px-3 py-2", column.numeric && "text-right")}>
                  {row[column.key] ?? "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
