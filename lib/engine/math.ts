// lib/engine/math.ts
/** clamp/clamp01 are the schema layer's (non-finite values map to the minimum). */
export { clamp, clamp01 } from "@/lib/engine/schemas/normalize";

/** Sum in array order (ENGINE §1.3 rule 2). */
export function sum(values: readonly number[]): number {
  let total = 0;
  for (const v of values) total += v;
  return total;
}
export function mean(values: readonly number[]): number | null {
  return values.length === 0 ? null : sum(values) / values.length;
}
/** Population standard deviation; null for an empty list. */
export function populationSd(values: readonly number[]): number | null {
  const m = mean(values);
  return m === null ? null : Math.sqrt(sum(values.map((v) => (v - m) ** 2)) / values.length);
}
/** Linear-interpolation quantile (type 7): h = (n − 1)·q (ENGINE §15). */
export function quantile(values: readonly number[], q: number): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const h = (sorted.length - 1) * q;
  const lo = sorted[Math.floor(h)] as number;
  const hi = sorted[Math.ceil(h)] as number;
  return lo + (h - Math.floor(h)) * (hi - lo);
}
export function shareOf<T>(items: readonly T[], predicate: (item: T) => boolean): number {
  return items.length === 0 ? 0 : items.filter(predicate).length / items.length;
}
/** 9 significant digits, so canonical exports and digests are stable (DM §9 rule 5). */
export function round9(value: number): number {
  return Number.isFinite(value) ? Number(value.toPrecision(9)) : value;
}
