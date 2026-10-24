"use client";

import { CheckIcon, CircleAlertIcon, CircleXIcon } from "lucide-react";

import { formatBandRange, formatValue, type ValueUnit } from "@/components/charts/axis";
import { DotMeter } from "@/components/shared/dot-meter";
import { TableExport } from "@/components/shared/table-export";
import type { TableColumn } from "@/components/shared/table-format";
import { cn } from "@/lib/utils";
import { shortId } from "@/lib/utils/format";

import type { ReportSection } from "@/lib/engine/schemas/report";

import { verdictView } from "../report-model";

type Verdict = NonNullable<ReportSection["verdict"]>;
const RULE = { ink: "border-foreground", warning: "border-warning", destructive: "border-destructive" } as const;
const ICON = { go: CheckIcon, conditional_go: CircleAlertIcon, limited_release: CircleAlertIcon, no_go: CircleXIcon } as const;
const COLUMNS: readonly TableColumn[] = [
  { key: "metric", label: "Metric" },
  { key: "letter", label: "Variant" },
  { key: "median", label: "Median", numeric: true, sortKey: "median__sort" },
  { key: "band", label: "10–90%" },
  { key: "threshold", label: "Threshold", numeric: true, sortKey: "threshold__sort" },
  { key: "passes", label: "Passes" },
];
const SCORE_METRICS = /sentiment|eiIndex/;
const unitOf = (metric: string): ValueUnit => (SCORE_METRICS.test(metric) ? "score" : "share");

type VerdictBannerProps = Readonly<{ verdict: Verdict; reportId: string; changeAnchor: string }>;

/** UI §11.4: the verdict is the first block of §1: tone rule, dot meter + word, ceiling line (always), conditions, evidence table. */
export function VerdictBanner({ verdict, reportId, changeAnchor }: VerdictBannerProps) {
  const view = verdictView(verdict);
  const Icon = ICON[verdict.value];
  const rows = verdict.evidenceTable.map((row) => ({
    metric: row.metric,
    letter: row.letter,
    median: formatValue(unitOf(row.metric), row.median),
    ...(row.median === null ? {} : { median__sort: row.median }),
    band: row.p10 !== null && row.p90 !== null ? formatBandRange(unitOf(row.metric), row.p10, row.p90) : "—",
    threshold: formatValue(unitOf(row.metric), row.threshold),
    threshold__sort: row.threshold,
    passes: row.passes ? "passes" : "fails",
  }));
  return (
    <section aria-label="Verdict summary" className={cn("my-6 flex flex-col gap-4 rounded-r-lg border-l-4 bg-card px-6 py-5 shadow-sheet", RULE[view.tone])}>
      <div className="flex flex-wrap items-center gap-4">
        <DotMeter filled={view.dots} of={4} label="" tone={view.tone} />
        <p className="flex items-center gap-2 font-serif text-display-md">
          <Icon aria-hidden className="size-7" />
          {view.label}
        </p>
      </div>
      <p className="max-w-measure text-sm text-ink-2">{view.ceiling}</p>
      {view.conditions.length > 0 ? (
        <div>
          <h3 className="text-sm font-semibold">Conditions</h3>
          <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5">
            {view.conditions.map((condition) => (
              <li key={condition.number}>
                {condition.text}{" "}
                <span className="text-sm text-muted-foreground">· {condition.owner}</span>
                {condition.gating ? <span className="readout ml-2 text-xs font-semibold text-negative-ink">GATING</span> : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm" data-print="hide">
        <a href={`#${changeAnchor}`} className="text-signal-ink underline underline-offset-2">What would change our mind ↓</a>
        <a href="#verdict-evidence" className="text-signal-ink underline underline-offset-2">Evidence table ↓</a>
      </p>
      <div id="verdict-evidence" className="relative overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <caption className="mb-2 text-left"><div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">Verdict evidence</span>
            <TableExport filename={`report-${shortId(reportId)}-verdict-evidence.csv`} columns={COLUMNS} rows={rows} />
          </div></caption>
          <thead>
            <tr className="border-b border-border-strong text-left text-xs text-muted-foreground">
              {COLUMNS.map((column) => (
                <th key={column.key} scope="col" className="px-2 py-1.5 font-medium">{column.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.metric}:${row.letter}`} className="border-b border-border">
                <td className="px-2 py-2">{row.metric}</td>
                <td className="px-2 py-2">{row.letter}</td>
                <td className="px-2 py-2 font-semibold">{row.median}</td>
                <td className="readout px-2 py-2 text-xs">{row.band}</td>
                <td className="px-2 py-2">{row.threshold}</td>
                <td className="px-2 py-2">
                  {row.passes === "passes" ? (
                    <span className="inline-flex items-center gap-1"><CheckIcon aria-hidden className="size-3.5" />passes</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-negative-ink"><CircleXIcon aria-hidden className="size-3.5" />fails</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
