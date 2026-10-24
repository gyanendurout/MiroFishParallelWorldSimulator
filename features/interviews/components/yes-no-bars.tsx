import { formatPercent } from "@/lib/utils/format";

type YesNoRow = Readonly<{ id: string; label: string; n: number; yes: number; no: number }>;

const PERCENT = 100;

/** One 100% bar per row: yes in world ink, no in the neutral data grey, both named inside with their share (2 px gap). */
export function YesNoBars({ rows }: Readonly<{ rows: readonly YesNoRow[] }>) {
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => (
        <li key={row.id} className="flex flex-col gap-1">
          <span className="flex items-baseline justify-between gap-2 text-sm">
            <span>{row.label}</span>
            <span className="readout text-xs text-muted-foreground">n = {row.n}</span>
          </span>
          {row.yes + row.no === 0 ? (
            <span className="text-sm text-muted-foreground">No yes/no answers mapped.</span>
          ) : (
          <span className="flex h-7 gap-0.5 overflow-hidden rounded-md" role="img" aria-label={`${row.label}: ${formatPercent(row.yes)} yes, ${formatPercent(row.no)} no`}>
            <span className="flex items-center bg-world px-2 text-xs font-semibold text-world-foreground" style={{ flexGrow: row.yes * PERCENT }}>
              {row.yes >= 0.12 ? `Yes ${formatPercent(row.yes)}` : null}
            </span>
            <span className="flex items-center bg-viz-other px-2 text-xs font-semibold text-foreground" style={{ flexGrow: row.no * PERCENT }}>
              {row.no >= 0.12 ? `No ${formatPercent(row.no)}` : null}
            </span>
          </span>
          )}
        </li>
      ))}
    </ul>
  );
}
