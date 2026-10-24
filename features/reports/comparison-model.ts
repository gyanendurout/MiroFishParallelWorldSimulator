import { isHollow, rankingLine } from "@/components/charts/lift-model";

import type { LiftRow } from "./chart-data";

export const METRIC_LABEL: Readonly<Record<string, string>> = {
  intentMean: "Intent",
  sentimentMean: "Sentiment",
  awarenessRate: "Awareness",
  "shareOfVoice.subject": "Share of voice",
  negShare: "Negative share",
};
const METRIC_ORDER = Object.keys(METRIC_LABEL);
/** Metrics where a lower number is the better outcome. */
const GOOD_DOWN: ReadonlySet<string> = new Set(["negShare"]);

export type ComparisonCell = Readonly<{ row: LiftRow; better: boolean | null; best: boolean }>;
export type ComparisonRow = Readonly<{ metric: string; label: string; cells: ReadonlyMap<string, ComparisonCell> }>;

/** Better = the lift points the good way for the metric; null when the band includes 0 (no clear difference, FR-CMP-04). */
const betterThan = (row: LiftRow): boolean | null => (isHollow(row) ? null : row.median > 0 !== GOOD_DOWN.has(row.metric));

/** Rows per metric present in the lifts table; the best variant per row is the clearly better one with the largest goodness. */
export function comparisonRows(lifts: readonly LiftRow[]): ComparisonRow[] {
  const metrics = [...new Set(lifts.map((lift) => lift.metric))].toSorted((a, b) => {
    const rank = (key: string) => (METRIC_ORDER.includes(key) ? METRIC_ORDER.indexOf(key) : METRIC_ORDER.length);
    return rank(a) - rank(b);
  });
  return metrics.map((metric) => {
    const rows = lifts.filter((lift) => lift.metric === metric);
    const goodness = (row: LiftRow): number => (GOOD_DOWN.has(metric) ? -row.median : row.median);
    const best = rows.filter((row) => betterThan(row) === true).toSorted((a, b) => goodness(b) - goodness(a))[0];
    return {
      metric,
      label: METRIC_LABEL[metric] ?? metric,
      cells: new Map(rows.map((row) => [row.variant, { row, better: betterThan(row), best: row === best }])),
    };
  });
}

export const variantLetters = (lifts: readonly LiftRow[]): string[] => [...new Set(lifts.map((lift) => lift.variant))].toSorted();

/** The ranking sentence for the template's primary metric (EN §3.3: intent for launch & pricing). */
export function primaryRanking(lifts: readonly LiftRow[], metric: string, baseline: string): string | null {
  const rows = lifts.filter((lift) => lift.metric === metric);
  return rows.length === 0 ? null : rankingLine((METRIC_LABEL[metric] ?? metric).toLowerCase(), baseline, rows);
}
