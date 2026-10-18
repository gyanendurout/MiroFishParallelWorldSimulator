import { z } from "zod";

import { SlugSchema } from "./common";
import { ChartTypeEnum, type ChartType } from "./enums";
import { cleanText, slugify, truncate, uniqueBy } from "./normalize";

/** ChartSpec (ENGINE.md section 17.9): what the writer may ask the UI to draw. */
export const CHART_X_KINDS = ["round", "simDay", "price", "bin", "segment", "variant"] as const;
export const CHART_UNITS = ["share", "score", "usd", "count", "index"] as const;
export type ChartXKind = (typeof CHART_X_KINDS)[number];

/** Allowed (type, x.kind) pairs; anything else is dropped and listed in the audit. */
export const CHART_COMPATIBLE_X: Readonly<Record<ChartType, readonly ChartXKind[]>> = {
  trajectory: ["round", "simDay"],
  distribution: ["bin", "segment", "variant"],
  share_of_voice: ["round", "simDay", "variant"],
  segment_bars: ["segment"],
  lift: ["variant", "price"],
  psm: ["price"],
  demand: ["price"],
};

export const ChartSpecSchema = z.object({
  id: SlugSchema,
  type: ChartTypeEnum,
  title: z.string().min(1).max(90),
  caption: z.string().max(200),
  series: z
    .array(
      z.object({ key: z.string().min(1).max(80), label: z.string().max(60), band: z.boolean() }),
    )
    .min(1)
    .max(8),
  x: z.object({ kind: z.enum(CHART_X_KINDS), label: z.string().max(40) }),
  y: z.object({
    label: z.string().max(40),
    unit: z.enum(CHART_UNITS),
    min: z.number().optional(),
    max: z.number().optional(),
  }),
  base: z.string().max(120),
});
export type ChartSpec = z.infer<typeof ChartSpecSchema>;

export const ChartSpecLLMSchema = z.object({
  id: z.string(),
  type: ChartTypeEnum,
  title: z.string().describe("states the finding, at most 90 characters"),
  caption: z.string(),
  series: z.array(
    z.object({
      key: z.string().describe("a series key from the evidence pack"),
      label: z.string(),
      band: z.boolean(),
    }),
  ),
  x: z.object({ kind: z.enum(CHART_X_KINDS), label: z.string() }),
  y: z.object({
    label: z.string(),
    unit: z.enum(CHART_UNITS),
    min: z.number().nullable(),
    max: z.number().nullable(),
  }),
});
export type ChartSpecLLM = z.infer<typeof ChartSpecLLMSchema>;

export interface ChartContext {
  /** Keys of pack.series plus derived tables (hist:A:sentiment, sov:A, lift:intentMean, psm:Q1, gg:Q2). */
  readonly knownSeriesKeys: ReadonlySet<string>;
  /** Filled by code, e.g. "n = 80 agents x 3 replicas, Day 8". */
  readonly base: string;
}
export interface DroppedChart {
  readonly chartId: string;
  readonly reason: "unknown_series" | "incompatible_axis" | "duplicate_id";
}
type ChartResult = { readonly spec: ChartSpec } | { readonly dropped: DroppedChart };

function normalizeChart(chart: ChartSpecLLM, index: number, ctx: ChartContext): ChartResult {
  const id = slugify(chart.id) || `chart-${index + 1}`;
  if (!CHART_COMPATIBLE_X[chart.type].includes(chart.x.kind)) {
    return { dropped: { chartId: id, reason: "incompatible_axis" } };
  }
  const series = uniqueBy(chart.series, (s) => s.key).slice(0, 8);
  if (series.length === 0 || series.some((s) => !ctx.knownSeriesKeys.has(s.key))) {
    return { dropped: { chartId: id, reason: "unknown_series" } };
  }
  const spec: ChartSpec = {
    id,
    type: chart.type,
    title: truncate(cleanText(chart.title), 90) || id,
    caption: truncate(cleanText(chart.caption), 200),
    series: series.map((s) => ({
      key: s.key,
      label: truncate(cleanText(s.label), 60),
      band: s.band,
    })),
    x: { kind: chart.x.kind, label: truncate(cleanText(chart.x.label), 40) },
    y: {
      label: truncate(cleanText(chart.y.label), 40),
      unit: chart.y.unit,
      ...(chart.y.min === null ? {} : { min: chart.y.min }),
      ...(chart.y.max === null ? {} : { max: chart.y.max }),
    },
    base: truncate(ctx.base, 120),
  };
  return { spec: ChartSpecSchema.parse(spec) };
}

/** Keeps at most 3 valid charts; unknown series keys, incompatible type/x pairs and repeated ids drop. */
export function normalizeCharts(
  raw: readonly ChartSpecLLM[],
  ctx: ChartContext,
): { charts: ChartSpec[]; dropped: DroppedChart[] } {
  const results = raw.map((chart, index) => normalizeChart(chart, index, ctx));
  const specs = results.flatMap((r) => ("spec" in r ? [r.spec] : []));
  const charts = uniqueBy(specs, (c) => c.id);
  const repeated = specs.filter((c, i) => specs.findIndex((other) => other.id === c.id) !== i);
  const dropped = [
    ...results.flatMap((r) => ("dropped" in r ? [r.dropped] : [])),
    ...repeated.map((c) => ({ chartId: c.id, reason: "duplicate_id" as const })),
  ];
  return { charts: charts.slice(0, 3), dropped };
}
