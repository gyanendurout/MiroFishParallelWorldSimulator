/*
 * Market price data for pickleball paddles (ENGINE.md section 3.5 seed facts, USD). Model prices are
 * not here: the only model price table is lib/ai/cost.ts (ENGINE.md section 16.2).
 */
import { deepFreeze } from "./freeze";

/** Lower bounds in USD: entry < $100, mid $100-199, premium $200-299, elite $300+. */
export const PRICE_BANDS = deepFreeze([
  { id: "entry", label: "Entry", min: 0 },
  { id: "mid", label: "Mid", min: 100 },
  { id: "premium", label: "Premium", min: 200 },
  { id: "elite", label: "Elite", min: 300 },
] as const);
export type PriceBand = (typeof PRICE_BANDS)[number]["id"];

/** Flagship paddles cluster in this range. */
export const FLAGSHIP_PRICE_RANGE = deepFreeze({ min: 250, max: 333 } as const);

/** Default Gabor-Granger ladder (ENGINE.md section 18.5: 3-8 ascending prices). */
export const DEFAULT_GG_LADDER = deepFreeze([99, 149, 199, 249, 299, 349] as const);

export function priceBandOf(price: number): PriceBand {
  return PRICE_BANDS.findLast((band) => price >= band.min)?.id ?? "entry";
}

/**
 * A Gabor-Granger ladder from variant prices (ENGINE.md section 18.8 "ladder from the variants"):
 * unique and ascending; fewer than 3 prices are padded with the default ladder; at most 8 rungs.
 */
export function ladderFromPrices(prices: readonly number[]): number[] {
  const unique = [...new Set(prices.filter((p) => Number.isFinite(p) && p > 0))].sort(
    (a, b) => a - b,
  );
  if (unique.length >= 3) return unique.slice(0, 8);
  const fill = DEFAULT_GG_LADDER.filter((p) => !unique.includes(p)).slice(0, 8 - unique.length);
  return [...unique, ...fill].sort((a, b) => a - b);
}
