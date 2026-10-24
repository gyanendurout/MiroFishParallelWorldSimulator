import type { PanelResults } from "@/lib/engine/schemas";

const ACCEPT = 4;
/** Phase 1's GgResultSchema (PanelResults.gaborGranger). */
export type GgResult = NonNullable<PanelResults["gaborGranger"]>;
export type GgRespondent = { readonly agentIndex: number; readonly segmentId: string | null; readonly ratings: readonly (number | null)[] };

/** r'_1 = r_1; r'_k = min(r_k, r'_{k−1}). */
export function monotoneRatings(ratings: readonly number[]): number[] {
  return ratings.reduce<number[]>((out, r, k) => [...out, k === 0 ? r : Math.min(r, out[k - 1] ?? r)], []);
}

/** The walk's end on a monotone vector: max{ p_k : r'_k ≥ 4 }, 0 when none. */
export function ggValue(ladder: readonly number[], ratings: readonly number[]): number {
  const repaired = monotoneRatings(ratings);
  return ladder.reduce((best, price, k) => ((repaired[k] ?? 0) >= ACCEPT ? Math.max(best, price) : best), 0);
}

const demandOf = (ladder: readonly number[], values: readonly number[]): number[] => ladder.map((p) => (values.length === 0 ? 0 : values.filter((v) => v >= p).length / values.length));

/** Arc elasticities between rungs; a rung pair with zero mean demand reports 0 (D53, GgResultSchema has no nulls). */
function elasticities(ladder: readonly number[], demand: readonly number[]): number[] {
  const mid = (a: number, b: number): number => (a + b) / 2;
  return ladder.slice(0, -1).map((p, k) => {
    const [d0, d1, p1] = [demand[k] ?? 0, demand[k + 1] ?? 0, ladder[k + 1] ?? p];
    return mid(d0, d1) === 0 ? 0 : (d1 - d0) / mid(d0, d1) / ((p1 - p) / mid(p, p1));
  });
}

/** ENGINE §18.5; respondents with an unmapped rung are excluded and counted (D27; PanelResults.excluded holds the count). */
export function computeGaborGranger(input: { readonly ladder: readonly number[]; readonly respondents: readonly GgRespondent[] }): { result: GgResult; excluded: number } {
  const valid = input.respondents.flatMap((r) => (r.ratings.length === input.ladder.length && r.ratings.every((x) => x !== null && Number.isInteger(x) && x >= 1 && x <= 5) ? [{ ...r, ratings: r.ratings.filter((x): x is number => x !== null) }] : []));
  const values = valid.map((r) => ggValue(input.ladder, r.ratings));
  const demand = demandOf(input.ladder, values);
  const revenue = input.ladder.map((p, k) => p * (demand[k] ?? 0));
  const top = Math.max(0, ...revenue);
  const best = top === 0 ? -1 : revenue.indexOf(top); // ties: the lower price; no revenue at any rung: null
  const segments = [...new Set(valid.map((r) => r.segmentId ?? "unknown"))].sort();
  const segmentValues = (seg: string): number[] => valid.filter((r) => (r.segmentId ?? "unknown") === seg).map((r) => ggValue(input.ladder, r.ratings));
  return {
    result: {
      n: values.length, ladder: [...input.ladder], demand, revenue, revenueMaxPrice: best < 0 ? null : (input.ladder[best] ?? null), elasticities: elasticities(input.ladder, demand),
      bySegment: Object.fromEntries(segments.map((seg) => [seg, { n: segmentValues(seg).length, demand: demandOf(input.ladder, segmentValues(seg)) }])),
    },
    excluded: input.respondents.length - valid.length,
  };
}
