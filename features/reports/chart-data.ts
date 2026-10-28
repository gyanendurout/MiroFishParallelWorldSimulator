import type { ValueUnit } from "@/components/charts/axis";
import type { DistributionRow } from "@/components/charts/bars-model";
import type { LiftClass } from "@/components/charts/lift-model";

import type { ChartSourcesDto } from "./chart-sources";

type SeriesPoint = Readonly<{ round: number; simDay: number; median: number | null; p10: number | null; p90: number | null; n: number }>;
export type SeriesEntry = Readonly<{ metric: string; letter: string; segmentId?: string; points: readonly SeriesPoint[] }>;
export type PsmLike = Readonly<{
  n: number;
  curves: readonly Readonly<{ price: number; tooCheap: number; bargain: number; gettingExpensive: number; tooExpensive: number }>[];
  pmc: number | null;
  opp: number | null;
  ipp: number | null;
  pme: number | null;
}>;
export type GgLike = Readonly<{ n: number; ladder: readonly number[]; demand: readonly number[]; revenueMaxPrice: number | null }>;
export type SovLike = Readonly<{ subject: string; shares: Readonly<Record<string, number>> }>;
type SpecLike = Readonly<{
  type: string;
  series: readonly Readonly<{ key: string; label: string; band: boolean }>[];
  x: Readonly<{ kind: string }>;
  y: Readonly<{ unit: ValueUnit }>;
}>;
export type LiftRow = Readonly<{
  metric: string;
  variant: string;
  kind: "ratio" | "delta";
  median: number;
  p10: number | null;
  p90: number | null;
  n: number;
  classification: LiftClass;
  paired: boolean;
}>;

/**
 * The R23 `series` payload (API.md R23 "every chart renders without another request"): beside the
 * metric series it carries the derived tables EN §17.9 names (`lift:`, `hist:`, `sov:`, `psm:`, `gg:`), keyed by the
 * full series key. Lane B serves it (T3.3); the page never makes another request for chart data.
 */
export type ChartSources = Readonly<{
  series: Readonly<Record<string, SeriesEntry>>;
  lifts: readonly LiftRow[];
  hist: Readonly<Record<string, readonly DistributionRow[]>>;
  sov: Readonly<Record<string, SovLike>>;
  psm: Readonly<Record<string, PsmLike>>;
  gg: Readonly<Record<string, GgLike>>;
}>;

/** The R23 payload as the chart code reads it: a lift row without a median says nothing and is dropped. */
export function toChartSources(dto: ChartSourcesDto): ChartSources {
  return {
    ...dto,
    lifts: dto.lifts.flatMap((lift) => (lift.median === null ? [] : [{ ...lift, median: lift.median }])),
  };
}

export type LevelRow = Readonly<{ id: string; label: string; median: number | null; p10: number | null; p90: number | null; n: number }>;
export type ResolvedChart =
  | Readonly<{
      kind: "trajectory";
      unit: ValueUnit;
      xKind: "round" | "simDay";
      lines: readonly Readonly<{ id: string; label: string; band: boolean; segmentId: string | null; letter: string; points: readonly SeriesPoint[] }>[];
    }>
  | Readonly<{ kind: "levels"; unit: ValueUnit; rows: readonly LevelRow[] }>
  | Readonly<{ kind: "lift"; metric: string; rows: readonly LiftRow[] }>
  | Readonly<{ kind: "distribution"; rows: readonly DistributionRow[] }>
  | Readonly<{ kind: "sov"; sov: SovLike }>
  | Readonly<{ kind: "psm"; psm: PsmLike }>
  | Readonly<{ kind: "demand"; gg: GgLike }>
  | Readonly<{ kind: "unavailable"; reason: string }>;

const unavailable = (reason: string): ResolvedChart => ({ kind: "unavailable", reason });
const NOT_IN_REPORT = "Its data is not part of this report.";

function pick(spec: SpecLike, sources: ChartSources) {
  const picked = spec.series.flatMap((item) => {
    const entry = sources.series[item.key];
    return entry ? [{ ...item, entry }] : [];
  });
  return picked.length === spec.series.length && picked.length > 0 ? picked : null;
}

const firstKey = (spec: SpecLike): string => spec.series[0]?.key ?? "";
const tail = (spec: SpecLike, prefix: string): string | null => {
  const key = firstKey(spec);
  return key.startsWith(prefix) ? key.slice(prefix.length) : null;
};

function levels(spec: SpecLike, sources: ChartSources): ResolvedChart {
  const picked = pick(spec, sources);
  if (!picked) return unavailable(NOT_IN_REPORT);
  const rows = picked.map(({ key, label, entry }) => {
    const last = entry.points.filter((point) => point.median !== null).at(-1);
    return { id: key, label, median: last?.median ?? null, p10: last?.p10 ?? null, p90: last?.p90 ?? null, n: last?.n ?? 0 };
  });
  return { kind: "levels", unit: spec.y.unit, rows };
}

function trajectory(spec: SpecLike, sources: ChartSources): ResolvedChart {
  const picked = pick(spec, sources);
  if (!picked) return unavailable(NOT_IN_REPORT);
  if (spec.x.kind !== "round" && spec.x.kind !== "simDay") return unavailable("This axis is not supported.");
  return {
    kind: "trajectory",
    unit: spec.y.unit,
    xKind: spec.x.kind,
    lines: picked.map(({ key, label, band, entry }) => ({ id: key, label, band, segmentId: entry.segmentId ?? null, letter: entry.letter, points: entry.points })),
  };
}

/** PD-31 (revised): every chart reads the R23 payload; a spec whose data is absent is declared unavailable, never guessed. */
export function resolveChart(spec: SpecLike, sources: ChartSources): ResolvedChart {
  switch (spec.type) {
    case "trajectory":
      return trajectory(spec, sources);
    case "segment_bars":
      return levels(spec, sources);
    case "lift": {
      const metric = tail(spec, "lift:");
      const rows = sources.lifts.filter((row) => row.metric === metric);
      return metric !== null && rows.length > 0 ? { kind: "lift", metric, rows } : unavailable("There is no variant to compare.");
    }
    case "distribution": {
      const rows = sources.hist[firstKey(spec)];
      return rows && rows.length > 0 ? { kind: "distribution", rows } : unavailable(NOT_IN_REPORT);
    }
    case "share_of_voice": {
      const sov = sources.sov[firstKey(spec)];
      return sov ? { kind: "sov", sov } : unavailable(NOT_IN_REPORT);
    }
    case "psm": {
      const psm = sources.psm[firstKey(spec)];
      return psm ? { kind: "psm", psm } : unavailable("No price panel ran on the baseline run.");
    }
    case "demand": {
      const gg = sources.gg[firstKey(spec)];
      return gg ? { kind: "demand", gg } : unavailable("No price panel ran on the baseline run.");
    }
    default:
      return unavailable(NOT_IN_REPORT);
  }
}
