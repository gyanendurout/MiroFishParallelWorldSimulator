// lib/engine/metrics/lift.ts
import type { ScalarMetricKey } from "@/lib/engine/schemas";

import { band } from "./aggregate";

/** D21: rates and shares use the ratio; every other scalar key uses the delta. */
export const RATIO_METRICS: ReadonlySet<ScalarMetricKey> = new Set(["awarenessRate", "intentMean", "intentTop2Box", "shareOfVoice.subject"]);
const RATIO_FLOOR = 0.01;

export type LiftClassification = "clear_gain" | "clear_loss" | "no_clear_difference";
export type Lift = {
  readonly metric: ScalarMetricKey; readonly kind: "ratio" | "delta"; readonly median: number | null; readonly p10: number | null; readonly p90: number | null;
  readonly n: number; readonly classification: LiftClassification; readonly paired: boolean;
};
export type ReplicaValue = { readonly replicaIndex: number; readonly value: number | null };

export function classify(p10: number | null, p90: number | null): LiftClassification {
  if (p10 !== null && p10 > 0) return "clear_gain";
  if (p90 !== null && p90 < 0) return "clear_loss";
  return "no_clear_difference";
}

/** Lift of variant B over baseline A: paired by replica index, else all n_A × n_B combinations (FR-CMP-02). */
export function computeLift(input: { readonly metric: ScalarMetricKey; readonly baseline: readonly ReplicaValue[]; readonly variant: readonly ReplicaValue[]; readonly paired: boolean }): Lift {
  const kind = RATIO_METRICS.has(input.metric) ? "ratio" : "delta";
  const diff = (a: number, b: number): number => (kind === "ratio" ? (b - a) / Math.max(Math.abs(a), RATIO_FLOOR) : b - a);
  const valid = (xs: readonly ReplicaValue[]) => xs.flatMap((x) => (x.value === null ? [] : [{ replicaIndex: x.replicaIndex, value: x.value }]));
  const a = valid(input.baseline);
  const b = valid(input.variant);
  const diffs = input.paired
    ? a.flatMap((x) => b.filter((y) => y.replicaIndex === x.replicaIndex).map((y) => diff(x.value, y.value)))
    : a.flatMap((x) => b.map((y) => diff(x.value, y.value)));
  const summary = band(diffs);
  return { metric: input.metric, kind, ...summary, classification: classify(summary.p10, summary.p90), paired: input.paired };
}
