import { PSM } from "../constants";

type Answers = {
  readonly tooCheap: number;
  readonly bargain: number;
  readonly gettingExpensive: number;
  readonly tooExpensive: number;
};
export type PsmCurvePoint = {
  price: number;
  tooCheap: number;
  bargain: number;
  gettingExpensive: number;
  tooExpensive: number;
};

/** First index of `sorted` where `before` stops holding (`sorted` ascending, `before` monotone). */
function partition(sorted: readonly number[], before: (v: number) => boolean): number {
  let [lo, hi] = [0, sorted.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (before(sorted[mid] as number)) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const countBelow = (sorted: readonly number[], x: number): number => partition(sorted, (v) => v < x);
const countAtMost = (sorted: readonly number[], x: number): number => partition(sorted, (v) => v <= x);
const ascending = (values: readonly number[]): number[] => values.toSorted((a, b) => a - b);

/**
 * $1 grid from floor(min) to ceil(max) over all answers (GLOSSARY convention): TooCheap/Bargain are the shares with
 * threshold >= price (falling), GettingExpensive/TooExpensive the shares with threshold <= price (rising).
 * Sorted arrays and binary search keep a bootstrap resample at O(n log n + grid log n).
 */
export function buildPsmCurves(rs: readonly Answers[]): PsmCurvePoint[] {
  if (rs.length === 0) return [];
  const tc = ascending(rs.map((r) => r.tooCheap));
  const bg = ascending(rs.map((r) => r.bargain));
  const ge = ascending(rs.map((r) => r.gettingExpensive));
  const te = ascending(rs.map((r) => r.tooExpensive));
  const lo = Math.floor(Math.min(tc[0] as number, bg[0] as number, ge[0] as number, te[0] as number));
  const hi = Math.ceil(
    Math.max(tc.at(-1) as number, bg.at(-1) as number, ge.at(-1) as number, te.at(-1) as number),
  );
  const n = rs.length;
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i * PSM.gridStep).map((price) => ({
    price,
    tooCheap: (n - countBelow(tc, price)) / n,
    bargain: (n - countBelow(bg, price)) / n,
    gettingExpensive: countAtMost(ge, price) / n,
    tooExpensive: countAtMost(te, price) / n,
  }));
}
