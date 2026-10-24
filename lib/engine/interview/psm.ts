import type { PanelResults } from "@/lib/engine/schemas";

import { PSM } from "../constants";
import { quantile, shareOf } from "../math";
import type { Rng } from "../random";

/** Phase 1's PsmResultSchema (PanelResults.psm). */
export type PsmResult = NonNullable<PanelResults["psm"]>;
type PsmPoints = Pick<PsmResult, "pmc" | "opp" | "ipp" | "pme">;
export type PsmRespondent = { readonly agentIndex: number; readonly segmentId: string | null; readonly tooCheap: number; readonly bargain: number; readonly gettingExpensive: number; readonly tooExpensive: number };
type Curve = PsmResult["curves"][number];
type CurveKey = Exclude<keyof Curve, "price">;

export const isOrdered = (r: PsmRespondent): boolean => r.tooCheap <= r.bargain && r.bargain <= r.gettingExpensive && r.gettingExpensive <= r.tooExpensive;

/** $1 grid from floor(min) to ceil(max) over all answers (GLOSSARY convention). */
export function psmCurves(rs: readonly PsmRespondent[]): Curve[] {
  if (rs.length === 0) return [];
  const all = rs.flatMap((r) => [r.tooCheap, r.bargain, r.gettingExpensive, r.tooExpensive]);
  const lo = Math.floor(Math.min(...all));
  return Array.from({ length: Math.ceil(Math.max(...all)) - lo + 1 }, (_, i) => lo + i * PSM.gridStep).map((price) => ({
    price, tooCheap: shareOf(rs, (r) => r.tooCheap >= price), bargain: shareOf(rs, (r) => r.bargain >= price),
    gettingExpensive: shareOf(rs, (r) => r.gettingExpensive <= price), tooExpensive: shareOf(rs, (r) => r.tooExpensive <= price),
  }));
}

/** First step where d = f − g goes from > 0 to ≤ 0, x* = x_k + d_k / (d_k − d_{k+1}), rounded to $1; d_0 ≤ 0 → the first price (D27). */
export function crossing(curves: readonly Curve[], falling: CurveKey, rising: CurveKey): number | null {
  const first = curves[0];
  if (!first) return null;
  const d = curves.map((c) => c[falling] - c[rising]);
  if ((d[0] ?? 0) <= 0) return first.price;
  const k = d.findIndex((v, i) => v > 0 && (d[i + 1] ?? 1) <= 0);
  const dk = d[k] ?? 0;
  return k < 0 ? null : Math.round((curves[k]?.price ?? 0) + dk / (dk - (d[k + 1] ?? 0)));
}

export function psmPoints(rs: readonly PsmRespondent[]): PsmPoints {
  const c = psmCurves(rs);
  return { pmc: crossing(c, "tooCheap", "gettingExpensive"), opp: crossing(c, "tooCheap", "tooExpensive"), ipp: crossing(c, "bargain", "gettingExpensive"), pme: crossing(c, "bargain", "tooExpensive") };
}

function interval(values: readonly (number | null)[]): { p10: number; p90: number } | null {
  const xs = values.filter((v): v is number => v !== null);
  const p10 = quantile(xs, 0.1);
  const p90 = quantile(xs, 0.9);
  return p10 === null || p90 === null ? null : { p10, p90 };
}

/** ENGINE §18.4: order violations excluded and counted, 200 seeded bootstrap resamples, segment splits, < 30 answers warning. */
export function computePsm(input: { readonly respondents: readonly PsmRespondent[]; readonly rng: Pick<Rng, "int"> }): PsmResult {
  const valid = input.respondents.filter(isOrdered);
  const resample = (): PsmRespondent[] => Array.from({ length: valid.length }, () => valid[input.rng.int(0, valid.length - 1)]).filter((x): x is PsmRespondent => x !== undefined);
  const samples = Array.from({ length: valid.length === 0 ? 0 : PSM.bootstrap }, () => psmPoints(resample()));
  const segments = [...new Set(valid.map((r) => r.segmentId ?? "unknown"))].sort();
  return {
    ...psmPoints(valid), n: valid.length, excluded: input.respondents.length - valid.length, curves: psmCurves(valid),
    intervals: { pmc: interval(samples.map((s) => s.pmc)), opp: interval(samples.map((s) => s.opp)), ipp: interval(samples.map((s) => s.ipp)), pme: interval(samples.map((s) => s.pme)) },
    bySegment: Object.fromEntries(segments.map((seg) => {
      const members = valid.filter((r) => (r.segmentId ?? "unknown") === seg);
      return [seg, { ...psmPoints(members), n: members.length }];
    })),
    warning: valid.length < PSM.minRespondents ? "too_few_answers" : null,
  };
}
