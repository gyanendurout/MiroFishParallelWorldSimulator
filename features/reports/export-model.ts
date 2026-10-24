import type { TableColumn, TableRow } from "@/components/shared/table-format";
import { toCsv, toMarkdownTable } from "@/components/shared/table-format";
import { shortId } from "@/lib/utils/format";

import type { ReportDto } from "./contract-stub";

export const MANDATORY_LABEL = "synthetic evidence: directional, best for comparing options, not for absolute market sizing";
export type ExportTable = "predictions" | "risks" | "recommendations" | "lifts";
export type TableData = Readonly<{ columns: readonly TableColumn[]; rows: readonly TableRow[] }>;
type LiftExport = Readonly<{ metric: string; variant: string; kind: string; median: number; p10: number | null; p90: number | null; n: number; classification: string; paired: boolean }>;

const numeric = (key: string, label: string): TableColumn => ({ key, label, numeric: true, sortKey: `${key}__sort` });
/** A numeric cell: display text for the screen, the raw number (under `__sort`) for the file. */
const cell = (key: string, value: number | null, text: string): TableRow => (value === null ? { [key]: text } : { [key]: text, [`${key}__sort`]: value });
const MARKER = /\[\[([PN]\d+)\]\]/g;

/** `[[P12]]` → `[post ab12]` (EN §17.6); unknown refs and narrative markers are dropped. */
function printCitations(bodyMd: string, evidence: ReportDto["sections"][number]["evidence"]): string {
  const byRef = new Map(evidence.map((entry) => [entry.ref, entry.postId]));
  return bodyMd.replace(MARKER, (_marker, ref: string) => {
    const postId = byRef.get(ref);
    return postId ? `[post ${shortId(postId)}]` : "";
  });
}

export function predictionsTable(report: ReportDto): TableData {
  return {
    columns: [
      { key: "variant", label: "Variant" },
      { key: "metric", label: "Metric" },
      numeric("median", "Median"),
      numeric("p10", "P10"),
      numeric("p90", "P90"),
      numeric("n", "n"),
      { key: "confidence", label: "Confidence" },
      { key: "grade", label: "Evidence grade" },
      { key: "basis", label: "Basis" },
    ],
    rows: report.predictions.map((p) => ({
      variant: p.letter,
      metric: p.label,
      ...cell("median", p.median, p.median === null ? "" : String(p.median)),
      ...cell("p10", p.p10, p.p10 === null ? "" : String(p.p10)),
      ...cell("p90", p.p90, p.p90 === null ? "" : String(p.p90)),
      ...cell("n", p.n, String(p.n)),
      confidence: `${p.confidenceWord} ${p.confidence}`,
      grade: p.evidenceGrade,
      basis: p.basis,
    })),
  };
}

export function risksTable(report: ReportDto): TableData {
  const risks = report.sections.flatMap((section) => section.risks ?? []);
  return {
    columns: ["Risk", "Probability", "Impact", "Proximity", "Recoverability", "Leading indicator", "Mitigation"].map((label) => ({ key: label, label })),
    rows: risks.map((risk) => ({
      Risk: risk.title,
      Probability: risk.probability,
      Impact: risk.impact,
      Proximity: risk.proximity,
      Recoverability: risk.recoverability,
      "Leading indicator": risk.leadingIndicator,
      Mitigation: risk.mitigation,
    })),
  };
}

export function recommendationsTable(report: ReportDto): TableData {
  const items = report.sections.flatMap((section) => section.recommendations ?? []);
  return {
    columns: [numeric("rank", "Rank"), { key: "text", label: "Recommendation" }, { key: "effect", label: "Expected effect" }, numeric("confidence", "Confidence")],
    rows: items.map((item) => ({ ...cell("rank", item.rank, String(item.rank)), text: item.text, effect: item.expectedEffect, ...cell("confidence", item.confidence, String(item.confidence)) })),
  };
}

export function liftsTable(lifts: readonly LiftExport[]): TableData {
  return {
    columns: [{ key: "metric", label: "Metric" }, { key: "variant", label: "Variant" }, { key: "kind", label: "Kind" }, numeric("median", "Median"), numeric("p10", "P10"), numeric("p90", "P90"), numeric("n", "n"), { key: "classification", label: "Classification" }, { key: "paired", label: "Paired" }],
    rows: lifts.map((lift) => ({
      metric: lift.metric,
      variant: lift.variant,
      kind: lift.kind,
      ...cell("median", lift.median, String(lift.median)),
      ...cell("p10", lift.p10, lift.p10 === null ? "" : String(lift.p10)),
      ...cell("p90", lift.p90, lift.p90 === null ? "" : String(lift.p90)),
      ...cell("n", lift.n, String(lift.n)),
      classification: lift.classification,
      paired: lift.paired ? "yes" : "no",
    })),
  };
}

/** A whole report as a CSV file body (raw numbers, RFC 4180, formula-injection guard from `toCsv`). */
export function tableToCsv(table: TableData): string {
  return toCsv(table.columns, table.rows);
}

const tableBlock = (title: string, table: TableData): string[] =>
  table.rows.length === 0 ? [] : [`## ${title}`, "", toMarkdownTable(table.columns, table.rows), ""];

/**
 * The report as Markdown (EN §17.9 spirit): the mandatory label first, verdict, every finished section (a failed or
 * unfinished one leaves a note), then the predictions, risks and recommendations tables with raw numbers. The file
 * is text: section bodies are written by the model and are NOT sanitised for HTML rendering.
 */
export function reportToMarkdown(report: ReportDto): string {
  const verdict = report.verdict ? [`**Verdict: ${report.verdict.label}**`, `_${report.verdict.ceilingApplied ? "E4 ceiling applied. " : ""}Synthetic evidence only (E4)._`, ""] : [];
  const sections = report.sections.flatMap((section) =>
    section.status === "ok"
      ? [`## ${section.title}`, "", printCitations(section.bodyMd, section.evidence), ""]
      : [`## ${section.title}`, "", `_This section is ${section.status === "failed" ? "missing: it could not be written" : "not finished yet"}._`, ""],
  );
  const tables = [
    ...tableBlock("Predictions", predictionsTable(report)),
    ...tableBlock("Risks", risksTable(report)),
    ...tableBlock("Recommendations", recommendationsTable(report)),
  ];
  return [`# ${report.title}`, "", `_${MANDATORY_LABEL}_`, "", ...verdict, ...sections, ...tables].join("\n").trimEnd() + "\n";
}
