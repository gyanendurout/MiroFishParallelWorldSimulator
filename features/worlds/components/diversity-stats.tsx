import type { WorldStats } from "@/lib/engine/schemas/world";

import { diversityRows } from "../view-models";

/** A `dl` row of the diversity audit in readout type, separated by hairlines. */
export function DiversityStats({ stats }: Readonly<{ stats: WorldStats }>) {
  const rows = diversityRows(stats);
  return (
    <dl aria-label="Diversity audit" className="readout flex flex-wrap divide-x divide-border border-y border-border py-3 text-sm">
      {rows.map((row) => (
        <div key={row.label} className="flex flex-col gap-0.5 px-4 first:pl-0">
          <dt className="text-xs text-muted-foreground">{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
