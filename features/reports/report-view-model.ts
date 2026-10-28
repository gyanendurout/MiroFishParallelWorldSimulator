import type { ChartSources } from "./chart-data";
import type { ReportDto, ReportPageData, SegmentRefDto } from "./page-data";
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

/** Segment colour slots from the world (R23 `segments`); a segment it does not list takes the next free slot, by first appearance. */
export function segmentSlotsOf(segments: readonly SegmentRefDto[], sources: ChartSources): ReadonlyMap<string, number> {
  const slots = new Map(segments.map((segment) => [segment.id, segment.colorSlot]));
  const extra = [...new Set(Object.values(sources.series).flatMap((entry) => (entry.segmentId ? [entry.segmentId] : [])))].filter((id) => !slots.has(id));
  let next = Math.max(0, ...slots.values()) + 1;
  for (const id of extra) slots.set(id, next++);
  return slots;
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
