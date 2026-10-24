"use client";

import { TriangleAlertIcon } from "lucide-react";

import { RangeBar } from "@/components/charts/range-bar";
import { EvidenceBadge, type EvidenceGrade } from "@/components/shared/evidence-badge";
import { TableExport } from "@/components/shared/table-export";
import type { TableColumn, TableRow } from "@/components/shared/table-format";
import { shortId } from "@/lib/utils/format";

import type { ReportDto } from "../contract-stub";
import { predictionRow } from "../report-model";

const COLUMNS: readonly TableColumn[] = [
  { key: "metric", label: "Metric" },
  { key: "median", label: "Median", numeric: true, sortKey: "median__sort" },
  { key: "band", label: "10–90% band" },
  { key: "confidence", label: "Confidence" },
  { key: "basis", label: "Basis" },
  { key: "grade", label: "Grade" },
];
const CELL = "px-3 py-3 align-middle @max-2xl:flex @max-2xl:items-center @max-2xl:justify-between @max-2xl:gap-3 @max-2xl:px-0 @max-2xl:py-1.5 @max-2xl:before:text-xs @max-2xl:before:text-muted-foreground @max-2xl:before:content-[attr(data-label)]";

/** A basis that names a section or figure ("§4", "Fig. 3") links to it. */
function Basis({ text, anchors }: { readonly text: string; readonly anchors: ReadonlyMap<string, string> }) {
  const match = /(§\d+|Fig\. \d+)/.exec(text);
  const target = match?.[1] ? anchors.get(match[1]) : undefined;
  return target ? (
    <a href={`#${target}`} className="text-signal-ink underline underline-offset-2">
      {text}
    </a>
  ) : (
    <>{text}</>
  );
}

type PredictionTableProps = Readonly<{ report: ReportDto; replicas: number; agents: number; anchors: ReadonlyMap<string, string> }>;

/** UI §11.4 headline predictions: caption-row toolbar, range bars, a Low-confidence warning, E4 badge on every row. */
export function PredictionTable({ report, replicas, agents, anchors }: PredictionTableProps) {
  const rows = report.predictions.map((prediction) => ({ prediction, row: predictionRow(prediction) }));
  if (rows.length === 0) return null;
  const exportRows: TableRow[] = rows.map(({ row, prediction }) => ({
    metric: `${prediction.letter} · ${row.label}`,
    median: row.median,
    ...(prediction.median === null ? {} : { median__sort: prediction.median }),
    band: row.band,
    confidence: row.confidence,
    basis: row.basis,
    grade: row.grade,
  }));
  return (
    <div className="my-8 @container relative overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="mb-3 text-left"><div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-md font-semibold">Headline predictions · n = {replicas} replicas × {agents} agents</span>
          <TableExport filename={`report-${shortId(report.id)}-predictions.csv`} columns={COLUMNS} rows={exportRows} />
        </div></caption>
        <thead className="@max-2xl:sr-only">
          <tr className="border-b border-border-strong text-left text-xs text-muted-foreground">
            {COLUMNS.map((column) => (
              <th key={column.key} scope="col" className="px-3 py-2 font-medium">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="@max-2xl:flex @max-2xl:flex-col">
          {rows.map(({ row, prediction }) => (
            <tr key={row.key} className="border-b border-border @max-2xl:block @max-2xl:py-3">
              <td data-label="Metric" className={`${CELL} @max-2xl:font-semibold`}>
                <span>{prediction.letter !== "A" ? `${prediction.letter} · ` : ""}{row.label}</span>
              </td>
              <td data-label="Median" className={`${CELL} font-semibold`}>{row.median}</td>
              <td data-label="10–90% band" className={CELL}>
                <span className="flex items-center gap-3">
                  {row.bar ? <RangeBar {...row.bar} /> : null}
                  <span className="readout text-xs">{row.band}</span>
                </span>
              </td>
              <td data-label="Confidence" className={CELL}>
                <span className="flex flex-col">
                  <span className="inline-flex items-center gap-1">
                    {row.isLow ? <TriangleAlertIcon aria-hidden className="size-3.5 text-warning-ink" /> : null}
                    {row.confidence}
                  </span>
                  {row.isLow ? <span className="text-xs text-warning-ink">Treat as directional</span> : null}
                </span>
              </td>
              <td data-label="Basis" className={CELL}>
                <Basis text={row.basis} anchors={anchors} />
              </td>
              <td data-label="Grade" className={CELL}>
                <EvidenceBadge compact grade={row.grade as EvidenceGrade} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
