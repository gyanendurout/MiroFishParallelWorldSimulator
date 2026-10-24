import { formatBandRange, formatValue, type ValueUnit } from "@/components/charts/axis";
import { segmentColor } from "@/components/charts/palette";
import { toBandPoint, type BandPoint } from "@/components/charts/transforms";
import { pillForRunStatus, type PillStatus, type RunStatusValue } from "@/components/shared/status-pill";
import { formatPointsDelta, formatRoundLabel, formatScoreDelta } from "@/lib/utils/format";

export type RoundSlot = Readonly<{ round: number; startMinute: number; endMinute: number; hours: number; label: string }>;
export type LaneCell = "done" | "current" | "upcoming";
type RunSummary = Readonly<{
  id: string;
  replicaIndex: number;
  status: RunStatusValue;
  partialReason: string | null;
  currentRound: number;
  totalRounds: number;
}>;
export type ReplicaLane = Readonly<{
  id: string;
  index: number;
  label: string;
  cells: readonly LaneCell[];
  pill: PillStatus;
  endText: string;
}>;
type BandLike = Readonly<{ median: number | null; p10: number | null; p90: number | null; n: number }>;
type RoundRow = Readonly<{ round: number; metrics: Readonly<Record<string, BandLike | undefined>> }>;
export type AggregateLike = Readonly<{
  byRound: readonly RoundRow[];
  bySegment?: Readonly<Record<string, readonly RoundRow[]>>;
}>;
export type TileMetric = Readonly<{ key: string; label: string; unit: ValueUnit; good: "up" | "down"; anchor: string }>;

export const TILE_METRICS: readonly TileMetric[] = [
  { key: "awarenessRate", label: "Awareness", unit: "share", good: "up", anchor: "fig-awareness" },
  { key: "sentimentMean", label: "Sentiment", unit: "score", good: "up", anchor: "fig-sentiment" },
  { key: "intentMean", label: "Intent", unit: "share", good: "up", anchor: "fig-intent" },
  { key: "shareOfVoice.subject", label: "Share of voice", unit: "share", good: "up", anchor: "fig-sov" },
];

const PARTIAL: Readonly<Record<string, string>> = {
  cost_cap: "cost cap",
  group_cost_cap: "group cost cap",
  step_budget: "step budget",
  replicas_incomplete: "replicas incomplete",
};
const TERMINAL_GROUP: ReadonlySet<string> = new Set(["completed", "completed_partial", "failed", "cancelled"]);
const NO_CHANGE = 0.005;
const SPARK_LENGTH = 12;
const pad2 = (n: number): string => String(n).padStart(2, "0");
const usable = (status: string): boolean => status === "completed" || status === "completed_partial";

export const isTerminalGroup = (status: string): boolean => TERMINAL_GROUP.has(status);

export function toTimeline(rounds: readonly Readonly<{ round: number; startMinute: number; hours: number }>[]): RoundSlot[] {
  return rounds.map((r) => ({
    ...r,
    endMinute: r.startMinute + r.hours * 60,
    label: formatRoundLabel(r.startMinute, r.hours),
  }));
}

export function xForRound(round: number, timeline: readonly RoundSlot[]): number {
  return round <= 0 ? (timeline[0]?.startMinute ?? 0) : (timeline[round - 1]?.endMinute ?? 0);
}

function laneEnd(run: RunSummary, timeline: readonly RoundSlot[]): string {
  switch (run.status) {
    case "queued":
      return "waits for a free slot";
    case "running":
      return `R${pad2(run.currentRound + 1)} · ${timeline[run.currentRound]?.label ?? "running"}`;
    case "completed":
      return "completed";
    case "completed_partial":
      return PARTIAL[run.partialReason ?? ""] ?? "partial";
    default:
      return run.status;
  }
}

function cellFor(run: RunSummary, i: number): LaneCell {
  if (i < run.currentRound) return "done";
  return i === run.currentRound && run.status === "running" ? "current" : "upcoming";
}

export function toReplicaLanes(runs: readonly RunSummary[], timeline: readonly RoundSlot[]): ReplicaLane[] {
  return runs
    .toSorted((a, b) => a.replicaIndex - b.replicaIndex)
    .map((run) => ({
      id: run.id,
      index: run.replicaIndex,
      label: `Replica ${run.replicaIndex + 1}`,
      cells: Array.from({ length: run.totalRounds }, (_, i) => cellFor(run, i)),
      pill: pillForRunStatus(run.status),
      endText: laneEnd(run, timeline),
    }));
}

export function groupHeadline(runs: readonly Readonly<{ status: string }>[]): string {
  const total = runs.length;
  const done = runs.filter((r) => usable(r.status)).length;
  const failed = runs.filter((r) => r.status === "failed").length;
  if (failed > 0) return `${done} of ${total} completed, ${failed} failed`;
  return `${done} of ${total} ${total === 1 ? "replica" : "replicas"} completed`;
}

/** The last round every non-failed replica has finished. */
export function frontier(runs: readonly Readonly<{ status: string; currentRound: number }>[]): number {
  const alive = runs.filter((r) => r.status !== "failed").map((r) => r.currentRound);
  return alive.length ? Math.min(...alive) : 0;
}

function deltaFor(metric: TileMetric, change: number) {
  const text = metric.unit === "score" ? formatScoreDelta(change) : formatPointsDelta(change);
  const better = change > 0 === (metric.good === "up");
  const tone = Math.abs(change) < NO_CHANGE ? ("neutral" as const) : better ? ("positive" as const) : ("negative" as const);
  return { text, tone };
}

export function toMetricTile(aggregate: AggregateLike | null, metric: TileMetric, agents: number) {
  const rounds = (aggregate?.byRound ?? []).filter((row) => typeof row.metrics[metric.key]?.median === "number");
  const last = rounds.at(-1)?.metrics[metric.key];
  const previous = rounds.at(-2)?.metrics[metric.key]?.median ?? null;
  const empty = {
    label: metric.label,
    value: null as string | null,
    band: null as string | null,
    delta: null as ReturnType<typeof deltaFor> | null,
    spark: [] as (number | null)[],
    base: `of ${agents} agents`,
    href: `#${metric.anchor}`,
  };
  if (!last || last.median === null) return empty;
  const bounds = last.n >= 2 && last.p10 !== null && last.p90 !== null ? ([last.p10, last.p90] as const) : null;
  return {
    ...empty,
    value: formatValue(metric.unit, last.median),
    band: bounds ? formatBandRange(metric.unit, bounds[0], bounds[1]) : null,
    delta: previous === null ? null : deltaFor(metric, last.median - previous),
    spark: rounds.slice(-SPARK_LENGTH).map((row) => row.metrics[metric.key]?.median ?? null),
    base: bounds ? `n = ${last.n} · ${agents} agents` : "1 replica: no band",
  };
}

export function roundAnnouncement(round: number, timeline: readonly RoundSlot[], awareness: string | null): string {
  const label = timeline[round - 1]?.label ?? `Round ${round}`;
  return `${label} complete.${awareness ? ` Awareness ${awareness}.` : ""}`;
}

type LineStyle = Readonly<{ id: string; label: string; color: string }>;

function pointsOf(rows: readonly RoundRow[], key: string, timeline: readonly RoundSlot[]): BandPoint[] {
  return rows.flatMap((row) => {
    const band = row.metrics[key];
    return band && band.median !== null ? [toBandPoint(xForRound(row.round, timeline), band)] : [];
  });
}

/** Banded trajectory points for one scalar metric (x = simulated minute at each round end). */
export function trajectoryFromAggregate(
  aggregate: AggregateLike | null,
  key: string,
  timeline: readonly RoundSlot[],
  style: LineStyle,
) {
  return { ...style, points: pointsOf(aggregate?.byRound ?? [], key, timeline) };
}

export type SegmentRef = Readonly<{ id: string; name: string; colorSlot: number }>;

export function segmentTrajectories(
  aggregate: AggregateLike | null,
  key: string,
  timeline: readonly RoundSlot[],
  segments: readonly SegmentRef[],
) {
  return segments.map((segment) => ({
    id: segment.id,
    label: segment.name,
    color: segmentColor(segment.colorSlot),
    points: pointsOf(aggregate?.bySegment?.[segment.id] ?? [], key, timeline),
  }));
}
