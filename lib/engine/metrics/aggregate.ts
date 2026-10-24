// lib/engine/metrics/aggregate.ts
import { SCALAR_METRIC_KEYS, SEGMENT_METRIC_KEYS, type Band, type GroupAggregate, type RoundMetrics, type ScalarMetricKey, type SegmentMetricKey } from "@/lib/engine/schemas";

import { BAND } from "../constants";
import { clamp, quantile } from "../math";

/** Type-7 quantile held inside [min, max] of the inputs, so interpolation noise never leaves a schema bound. */
function boundedQuantile(xs: readonly number[], q: number): number | null {
  const value = quantile(xs, q);
  return value === null ? null : clamp(value, Math.min(...xs), Math.max(...xs));
}

/** Median and 10–90% band (type-7); n = 1 gives a median only; n = 0 is all null. Non-finite and null values are skipped. */
export function band(values: readonly (number | null)[]): Band {
  const xs = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (xs.length === 0) return { median: null, p10: null, p90: null, n: 0 };
  if (xs.length === 1) return { median: boundedQuantile(xs, 0.5), p10: null, p90: null, n: 1 };
  return { median: boundedQuantile(xs, 0.5), p10: boundedQuantile(xs, BAND.low), p90: boundedQuantile(xs, BAND.high), n: xs.length };
}

/** A scalar metric of one round; shareOfVoice.subject is the cumulative share (D20). */
export function scalarValue(m: RoundMetrics, key: ScalarMetricKey): number | null {
  switch (key) {
    case "shareOfVoice.subject": return m.shareOfVoice.cumulative.subject ?? 0;
    case "numericOnly.sentimentMean": return m.numericOnly.sentimentMean;
    case "numericOnly.intentMean": return m.numericOnly.intentMean;
    case "counts.posts": return m.counts.posts;
    default: return m[key];
  }
}

export type ReplicaRounds = { readonly runId: string; readonly rounds: readonly RoundMetrics[] };

const bandsFor = (rows: readonly RoundMetrics[]): Record<ScalarMetricKey, Band> =>
  Object.fromEntries(SCALAR_METRIC_KEYS.map((k) => [k, band(rows.map((m) => scalarValue(m, k)))])) as Record<ScalarMetricKey, Band>;
const segmentBands = (rows: readonly RoundMetrics[], seg: string): Record<SegmentMetricKey, Band> =>
  Object.fromEntries(SEGMENT_METRIC_KEYS.map((k) => [k, band(rows.map((m) => m.bySegment[seg]?.[k] ?? null))])) as Record<SegmentMetricKey, Band>;

/** The last round settled by every replica (ENGINE §15 "final"); 0 without replicas. */
export function finalRound(replicas: readonly ReplicaRounds[]): number {
  return replicas.length === 0 ? 0 : Math.min(...replicas.map((r) => Math.max(0, ...r.rounds.map((m) => m.round))));
}

/** Per-round and per-segment bands over the given replicas (ENGINE §15, DM §5 GroupAggregate). */
export function aggregateGroup(replicas: readonly ReplicaRounds[], computedAt: string): GroupAggregate {
  const at = (round: number): RoundMetrics[] => replicas.flatMap((r) => r.rounds.filter((m) => m.round === round));
  const maxRound = Math.max(0, ...replicas.flatMap((r) => r.rounds.map((m) => m.round)));
  const rounds = Array.from({ length: maxRound + 1 }, (_, round) => round).filter((round) => at(round).length > 0);
  const segments = [...new Set(replicas.flatMap((r) => r.rounds.flatMap((m) => Object.keys(m.bySegment))))].sort();
  return {
    replicasUsed: replicas.length, replicaIds: replicas.map((r) => r.runId),
    byRound: rounds.map((round) => ({ round, simDay: at(round)[0]?.simDay ?? 1, n: at(round).length, metrics: bandsFor(at(round)) })),
    bySegment: Object.fromEntries(segments.map((seg) => [seg, rounds.map((round) => ({ round, n: at(round).length, metrics: segmentBands(at(round), seg) }))])),
    final: bandsFor(at(finalRound(replicas))), computedAt,
  };
}
