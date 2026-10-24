"use client";

import { NativeSelect } from "@/components/shared/native-select";
import { TableExport, } from "@/components/shared/table-export";
import { cn } from "@/lib/utils";
import { formatCount } from "@/lib/utils/format";

import type { EntityRow, EntitySort } from "../list-model";

type ListProps = Readonly<{
  rows: readonly EntityRow[];
  types: readonly string[];
  type: string | null;
  sort: EntitySort;
  selectedId: string | null;
  onType: (type: string | null) => void;
  onSort: (sort: EntitySort) => void;
  onSelect: (id: string) => void;
}>;

const COLUMNS = [
  { key: "name", label: "Entity" },
  { key: "type", label: "Type" },
  { key: "mentions", label: "Mentions" },
  { key: "relations", label: "Relations" },
  { key: "salience", label: "Salience" },
] as const;
const SORTABLE: ReadonlySet<string> = new Set(["name", "mentions", "relations", "salience"]);

/** The table twin of the graph (FR-KG-04): the same filtered set, sortable, exportable. */
export function EntityList({ rows, types, type, sort, selectedId, onType, onSort, onSelect }: ListProps) {
  const exportRows = rows.map((row) => ({ ...row, salience: row.salience.toFixed(2) }));
  return (
    <section aria-labelledby="entity-list-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <h3 id="entity-list-heading" className="kicker mr-auto">
          Entities · {formatCount(rows.length)}
        </h3>
        <NativeSelect label="Type" value={type ?? ""} onChange={(e) => onType(e.target.value || null)}>
          <option value="">All types</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect label="Sort by" value={sort} onChange={(e) => onSort(e.target.value as EntitySort)}>
          <option value="salience">Salience</option>
          <option value="mentions">Mentions</option>
          <option value="relations">Relations</option>
          <option value="name">Name</option>
        </NativeSelect>
        <TableExport
          filename="entities.csv"
          columns={COLUMNS.map((c) => ({ key: c.key, label: c.label }))}
          rows={exportRows}
        />
      </div>
      <div className="relative max-h-[28rem] overflow-auto rounded-md border border-border">
        <table className="w-full text-left text-md">
          <caption className="sr-only">Entities in the knowledge graph</caption>
          <thead className="sticky top-0 bg-muted text-sm">
            <tr>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={sort === c.key ? (c.key === "name" ? "ascending" : "descending") : undefined}
                  className="px-3 py-2 font-semibold"
                >
                  {SORTABLE.has(c.key) ? (
                    <button type="button" onClick={() => onSort(c.key as EntitySort)} className="min-h-6 pointer-coarse:min-h-11">
                      {c.label}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                aria-selected={row.id === selectedId}
                className={cn("border-t border-border", row.id === selectedId && "bg-signal-wash")}
              >
                <td className="px-3 py-2">
                  <button type="button" onClick={() => onSelect(row.id)} className="min-h-6 text-left font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11">
                    {row.name}
                  </button>
                </td>
                <td className="px-3 py-2 text-muted-foreground">{row.type}</td>
                <td className="readout px-3 py-2">{row.mentions}</td>
                <td className="readout px-3 py-2">{row.relations}</td>
                <td className="readout px-3 py-2">{row.salience.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
