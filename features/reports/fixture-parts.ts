/**
 * TEMPORARY fixtures (USE_FIXTURES=1; removed in T4.7.5): building blocks for the report fixtures. Ids start with `fx-`
 * (PD-16); every post id is a fixed UUID so citation short ids are stable.
 */
import type { ChartSpec } from "@/lib/engine/schemas/chart-spec";

import type { ChartSources, LiftRow, SeriesEntry } from "./chart-data";

export const POSTS = [
  "0192f1c4-aaaa-7bbb-8ccc-00000000ab12",
  "0192f1c4-aaaa-7bbb-8ccc-00000000cd34",
  "0192f1c4-aaaa-7bbb-8ccc-00000000ef56",
  "0192f1c4-aaaa-7bbb-8ccc-00000000a789",
] as const;
const ROUNDS = 8;
const SEGMENTS = ["club", "rec", "value"] as const;
const SEGMENT_SHIFT: Readonly<Record<string, number>> = { club: 0.1, rec: -0.03, value: -0.1 };

const rise = (round: number, tau: number): number => 1 - Math.exp(-round / tau);
const r3 = (value: number): number => Math.round(value * 1000) / 1000;

function median(metric: string, round: number, shift: number): number {
  if (metric === "sentimentMean") return 0.02 + 0.2 * rise(round, 5) + shift;
  if (metric === "awarenessRate") return 0.1 + 0.55 * rise(round, 4) + shift;
  return 0.1 + 0.22 * rise(round, 4) + shift * 0.6;
}

function series(letter: string, metric: string, shift: number, segmentId?: string): SeriesEntry {
  const offset = shift + (segmentId ? (SEGMENT_SHIFT[segmentId] ?? 0) : 0);
  return {
    metric,
    letter,
    ...(segmentId ? { segmentId } : {}),
    points: Array.from({ length: ROUNDS }, (_, i) => {
      const m = median(metric, i + 1, offset);
      return { round: i + 1, simDay: Math.ceil((i + 1) / 2), median: r3(m), p10: r3(m - 0.03), p90: r3(m + 0.03), n: 3 };
    }),
  };
}

const lift = (metric: string, variant: string, median: number, classification: LiftRow["classification"], paired = true): LiftRow => ({
  metric,
  variant,
  kind: "ratio",
  median,
  p10: classification === "no_clear_difference" ? median - 0.06 : median - 0.05,
  p90: classification === "no_clear_difference" ? median + 0.06 : median + 0.05,
  n: 3,
  classification,
  paired,
});

export const COMPARE_LIFTS: readonly LiftRow[] = [
  lift("intentMean", "B", -0.13, "clear_loss"),
  lift("intentMean", "C", -0.39, "clear_loss", false),
  lift("sentimentMean", "B", -0.09, "clear_loss"),
  lift("sentimentMean", "C", 0.02, "no_clear_difference", false),
  lift("awarenessRate", "B", 0.02, "no_clear_difference"),
  lift("awarenessRate", "C", 0.01, "no_clear_difference", false),
  lift("negShare", "B", 0.18, "clear_loss"),
  lift("negShare", "C", -0.1, "clear_gain", false),
];

const PSM_CURVES = Array.from({ length: 12 }, (_, i) => {
  const price = 150 + i * 15;
  const t = i / 11;
  return { price, tooCheap: r3(Math.max(0, 0.8 - t * 1.2)), bargain: r3(Math.max(0, 0.7 - t * 1.1)), gettingExpensive: r3(Math.min(1, t * 1.1 + 0.1)), tooExpensive: r3(Math.min(1, t * 1.3)) };
});

export function baseSources(withLifts: boolean): ChartSources {
  const all: Record<string, SeriesEntry> = {};
  for (const metric of ["intentMean", "awarenessRate", "sentimentMean"]) {
    all[`A:${metric}`] = series("A", metric, 0);
    all[`B:${metric}`] = series("B", metric, -0.04);
    for (const segment of SEGMENTS) all[`A:${metric}:${segment}`] = series("A", metric, 0, segment);
  }
  return {
    series: all,
    lifts: withLifts ? COMPARE_LIFTS : [],
    hist: {
      "hist:A:sentiment": Array.from({ length: ROUNDS }, (_, i) => ({ id: `r${i + 1}`, label: `R${String(i + 1).padStart(2, "0")}`, hist: [0.1, 0.18, 0.4 - i * 0.01, 0.2 + i * 0.005, 0.12 + i * 0.005], n: 80 })),
    },
    sov: { "sov:A": { subject: "Kestrel Apex Foam", shares: { "Kestrel Apex Foam": 0.34, "Rival Pro X": 0.27, Unbranded: 0.39 } } },
    psm: { "psm:q-psm": { n: 74, curves: PSM_CURVES, pmc: 189, opp: 205, ipp: 219, pme: 249 } },
    gg: { "gg:q-gg": { n: 80, ladder: [179, 199, 219, 239, 259], demand: [0.72, 0.6, 0.44, 0.3, 0.18], revenueMaxPrice: 199 } },
  };
}

const METRIC_NAME: Readonly<Record<string, string>> = { intentMean: "Intent", awarenessRate: "Awareness", sentimentMean: "Sentiment" };
const SEGMENT_NAME: Readonly<Record<string, string>> = { club: "Club grinders", rec: "Weekend recreationals", value: "Value seekers" };
/** "A:intentMean:club" → "Club grinders"; "A:intentMean" → "Intent"; other keys keep their tail. */
const labelOf = (key: string): string => {
  const [, metric, segment] = key.split(":");
  if (segment) return SEGMENT_NAME[segment] ?? segment;
  return (metric ? METRIC_NAME[metric] : undefined) ?? (key.split(":").slice(1).join(" ") || key);
};

export const spec = (id: string, type: string, title: string, keys: readonly string[], xKind: string, unit: string, band = true) => ({
  id,
  type,
  title,
  caption: "Median and 10–90% band across 3 replicas.",
  series: keys.map((key) => ({ key, label: labelOf(key), band })),
  x: { kind: xKind, label: "Round" },
  y: { label: "Share of agents", unit },
  base: "n = 80 agents × 3 replicas, Day 4",
}) as ChartSpec;

export const evidence = (n: number) => [
  { ref: "P1", postId: POSTS[0], quote: "Too steep for a paddle I can try at the club for free." },
  { ref: "P2", postId: POSTS[1], quote: "Worth the spin if you play three times a week." },
  { ref: "P3", postId: POSTS[2], quote: "I will wait for a review before spending $219." },
  { ref: "P4", postId: POSTS[3], quote: "The foam core is the only real change." },
].slice(0, n);
