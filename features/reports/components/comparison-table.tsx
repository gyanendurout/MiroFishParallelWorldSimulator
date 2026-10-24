"use client";

import { liftText } from "@/components/charts/lift-model";
import { TableExport } from "@/components/shared/table-export";
import { cn } from "@/lib/utils";
import { shortId } from "@/lib/utils/format";

import type { LiftRow } from "../chart-data";
import { comparisonRows, primaryRanking, variantLetters } from "../comparison-model";
import { liftsTable } from "../export-model";
import type { ReportGroupRef } from "../contract-stub";

type ComparisonTableProps = Readonly<{
  lifts: readonly LiftRow[];
  groups: readonly ReportGroupRef[];
  reportId: string;
  primaryMetric: string;
  written: boolean;
}>;

/** §2 in comparison mode: lift cells with bracketed bands, ▲/▼ words for better/worse, "best" underlined, sticky first column. */
export function ComparisonTable({ lifts, groups, reportId, primaryMetric, written }: ComparisonTableProps) {
  const baseline = groups[0];
  if (!written || lifts.length === 0) {
    return <p className="my-6 text-ink-2">The comparison appears when the report is written.</p>;
  }
  const letters = variantLetters(lifts);
  const paired = lifts.every((lift) => lift.paired);
  const ranking = primaryRanking(lifts, primaryMetric, baseline?.letter ?? "A");
  const export_ = liftsTable(lifts);
  return (
    <div className="my-8 flex min-w-0 max-w-full flex-col gap-3">
      <div className="min-w-0 max-w-full relative overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <caption className="mb-3 text-left"><div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-md font-semibold">
              Lift vs {baseline?.letter ?? "A"} · {baseline?.label ?? ""} · {paired ? `paired n = ${lifts[0]?.n ?? 0}` : "unpaired"}
            </span>
            <TableExport filename={`report-${shortId(reportId)}-lifts.csv`} columns={export_.columns} rows={export_.rows} />
          </div></caption>
          <thead>
            <tr className="border-b border-border-strong text-left text-xs text-muted-foreground">
              <th scope="col" className="sticky left-0 bg-background px-3 py-2 font-medium">Metric</th>
              {letters.map((letter) => (
                <th key={letter} scope="col" className="px-3 py-2 font-medium">
                  {letter} · {groups.find((group) => group.letter === letter)?.label ?? ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {comparisonRows(lifts).map((entry) => (
              <tr key={entry.metric} className="border-b border-border">
                <th scope="row" className="sticky left-0 bg-background px-3 py-3 text-left font-medium">{entry.label}</th>
                {letters.map((letter) => {
                  const cell = entry.cells.get(letter);
                  if (!cell) return <td key={letter} className="px-3 py-3 text-muted-foreground">—</td>;
                  const hollow = cell.better === null;
                  return (
                    <td key={letter} className={cn("px-3 py-3", hollow && "text-muted-foreground")}>
                      <span className={cn("readout inline-block", cell.best && "border-b-2 border-primary")}>
                        {cell.better === null ? null : (
                          <span className={cell.better ? "text-positive-ink" : "text-negative-ink"}>
                            <span aria-hidden>{cell.row.median > 0 ? "▲ " : "▼ "}</span>
                            <span className="sr-only">{cell.better ? "better: " : "worse: "}</span>
                          </span>
                        )}
                        {liftText(cell.row)}
                        {cell.best ? <span className="sr-only"> (best)</span> : null}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ranking ? <p className="font-semibold">{ranking}</p> : null}
    </div>
  );
}
