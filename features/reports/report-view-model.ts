import type { ChartSources } from "./chart-data";
import type { ReportDto, ReportPageData } from "./contract-stub";
import type { OutlineEntry } from "./report-model";

const MAX_CHARTS_PER_SECTION = 2;
const FIRST_SENTENCE = /^(.+?[.!?])(\s|$)/;

/** Fig. numbers run across the report in outline order; the comparison lift plot takes Fig. 1 when present. */
export function figureStarts(report: ReportDto, outline: readonly OutlineEntry[], comparison: boolean): ReadonlyMap<string, number> {
  const starts = new Map<string, number>();
  let next = comparison ? 2 : 1;
  for (const entry of outline) {
    if (entry.part !== "section" || starts.has(entry.sectionId)) continue;
    const section = report.sections.find((candidate) => candidate.id === entry.sectionId);
    starts.set(entry.sectionId, next);
    next += Math.min(MAX_CHARTS_PER_SECTION, section?.charts.length ?? 0);
  }
  return starts;
}

/** Segment ids in order of first appearance get colour slots 1…n (R23 has no world colour slots). */
export function segmentSlotsOf(sources: ChartSources): ReadonlyMap<string, number> {
  const ids = [...new Set(Object.values(sources.series).flatMap((entry) => (entry.segmentId ? [entry.segmentId] : [])))];
  return new Map(ids.map((id, index) => [id, index + 1]));
}

/** The dek: the bottom line, else the first sentence of the verdict section's body. */
export function dekOf(report: ReportDto): string | null {
  if (report.bottomLine) return report.bottomLine.text;
  const verdictBody = report.sections.find((section) => section.id === "verdict" && section.status === "ok")?.bodyMd ?? "";
  const clean = verdictBody.replace(/\[\[[PN]\d+\]\]/g, "").replace(/\s+([.,;])/g, "$1").trim();
  return FIRST_SENTENCE.exec(clean)?.[1] ?? null;
}

const PRIMARY_BY_TEMPLATE: Readonly<Record<string, string>> = { launch_pricing_memo: "intentMean" };

export function primaryMetricOf(data: ReportPageData): string {
  return PRIMARY_BY_TEMPLATE[data.report.template] ?? data.series.lifts[0]?.metric ?? "intentMean";
}

export const isWritten = (status: string): boolean => status === "ready" || status === "partial";
export const isFinished = (status: string): boolean => status !== "queued" && status !== "generating";
