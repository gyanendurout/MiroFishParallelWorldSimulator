// lib/engine/report/predictions.ts
import type { Band, Prediction, ScalarMetricKey, VariantLetter } from "@/lib/engine/schemas";

import { clamp01 } from "../math";

const SIGNED: ReadonlySet<ScalarMetricKey> = new Set(["sentimentMean", "eiIndex", "numericOnly.sentimentMean"]);
/** Count and unbounded metrics: the band is read against max(|median|, 1) (addendum T2.9a-b ruling, ENGINE §17.4). */
const UNBOUNDED: ReadonlySet<ScalarMetricKey> = new Set(["counts.posts", "virality"]);
const DEFAULT_PICKS: readonly ScalarMetricKey[] = ["intentMean", "sentimentMean", "awarenessRate", "negShare"];
const MAX_PREDICTIONS = 8;
export const METRIC_LABEL: Readonly<Record<ScalarMetricKey, string>> = {
  awarenessRate: "Awareness", sentimentMean: "Sentiment (aware agents)", sentimentSd: "Stance diversity", negShare: "Negative share", posShare: "Positive share",
  intentMean: "Purchase intent", intentTop2Box: "Purchase intent top-2 box", virality: "Virality", "shareOfVoice.subject": "Share of voice", eiIndex: "Cross-segment talk (E-I)",
  engagementGini: "Engagement concentration (Gini)", "numericOnly.sentimentMean": "Sentiment, numeric-only baseline", "numericOnly.intentMean": "Intent, numeric-only baseline", "counts.posts": "Posts per round",
};
const UNIT: Readonly<Record<ScalarMetricKey, Prediction["unit"]>> = {
  awarenessRate: "share", sentimentMean: "score", sentimentSd: "score", negShare: "share", posShare: "share", intentMean: "score", intentTop2Box: "share", virality: "index",
  "shareOfVoice.subject": "share", eiIndex: "index", engagementGini: "index", "numericOnly.sentimentMean": "score", "numericOnly.intentMean": "score", "counts.posts": "count",
};
export type PredictionPick = { readonly metric: ScalarMetricKey; readonly letter: VariantLetter; readonly basis: string };

function bandRange(metric: ScalarMetricKey, median: number | null): number {
  if (UNBOUNDED.has(metric)) return Math.max(Math.abs(median ?? 0), 1);
  return SIGNED.has(metric) ? 2 : 1;
}

/** confidence = clamp01(1 − (p90 − p10) / range) · sqrt(min(1, n/5)); n < 2 → 0.35 (ENGINE §17.4). */
export function predictionConfidence(metric: ScalarMetricKey, b: Band): number {
  if (b.n < 2 || b.p10 === null || b.p90 === null) return 0.35;
  return clamp01(1 - (b.p90 - b.p10) / bandRange(metric, b.median)) * Math.sqrt(Math.min(1, b.n / 5));
}

export function confidenceWord(c: number): Prediction["confidenceWord"] {
  if (c >= 0.75) return "High";
  return c >= 0.5 ? "Moderate" : "Low";
}

/** Numbers come from the finals and cannot be altered by the writer; 4–8 rows (D41: defaults fill up to four). */
export function buildPredictions(input: { readonly finals: Readonly<Partial<Record<VariantLetter, Partial<Record<ScalarMetricKey, Band>>>>>; readonly picks: readonly PredictionPick[] }): Prediction[] {
  const defaults = DEFAULT_PICKS.map((metric): PredictionPick => ({ metric, letter: "A", basis: "Final round, median across replicas" }));
  const usable = [...input.picks, ...defaults].filter((p) => input.finals[p.letter]?.[p.metric] !== undefined);
  const unique = usable.filter((p, i) => usable.findIndex((q) => q.letter === p.letter && q.metric === p.metric) === i).slice(0, Math.max(4, Math.min(MAX_PREDICTIONS, input.picks.length)));
  return unique.map((p) => {
    const b = input.finals[p.letter]?.[p.metric] ?? { median: null, p10: null, p90: null, n: 0 };
    const confidence = predictionConfidence(p.metric, b);
    return { metric: p.metric, label: METRIC_LABEL[p.metric], letter: p.letter, median: b.median, p10: b.p10, p90: b.p90, n: b.n, unit: UNIT[p.metric], confidence, confidenceWord: confidenceWord(confidence), basis: p.basis.trim().slice(0, 200), evidenceGrade: "E4" };
  });
}
