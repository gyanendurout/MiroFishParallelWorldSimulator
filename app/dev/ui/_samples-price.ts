import type { PsmCurvePoint, PsmPoints } from "@/components/charts/price-model";

/**
 * Deterministic price-panel samples for the /dev/ui gallery: four logistic PSM curves on a $5 grid from $149 to
 * $299, their crossings found by bisection (GLOSSARY convention), and a Gabor-Granger ladder.
 */
const PRICE_MIN = 149;
const PRICE_MAX = 299;
const PRICE_STEP = 5;
const BISECTION_STEPS = 40;

type Curve = (price: number) => number;

const falling =
  (centre: number, spread: number): Curve =>
  (price) =>
    1 / (1 + Math.exp((price - centre) / spread));
const rising =
  (centre: number, spread: number): Curve =>
  (price) =>
    1 / (1 + Math.exp(-(price - centre) / spread));

const tooCheap = falling(172, 10);
const bargain = falling(208, 14);
const gettingExpensive = rising(214, 14);
const tooExpensive = rising(252, 12);

/** Price where a falling and a rising curve cross, between the grid ends. */
function crossing(fallingCurve: Curve, risingCurve: Curve): number {
  const bisect = (low: number, high: number, step: number): number => {
    const mid = (low + high) / 2;
    if (step === 0) return mid;
    return fallingCurve(mid) > risingCurve(mid)
      ? bisect(mid, high, step - 1)
      : bisect(low, mid, step - 1);
  };
  return Math.round(bisect(PRICE_MIN, PRICE_MAX, BISECTION_STEPS));
}

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

export const PSM_CURVES: readonly PsmCurvePoint[] = Array.from(
  { length: Math.floor((PRICE_MAX - PRICE_MIN) / PRICE_STEP) + 1 },
  (_, i) => {
    const price = PRICE_MIN + i * PRICE_STEP;
    return {
      price,
      tooCheap: round3(tooCheap(price)),
      bargain: round3(bargain(price)),
      gettingExpensive: round3(gettingExpensive(price)),
      tooExpensive: round3(tooExpensive(price)),
    };
  },
);

export const PSM_POINTS: PsmPoints = {
  pmc: crossing(tooCheap, gettingExpensive),
  opp: crossing(tooCheap, tooExpensive),
  ipp: crossing(bargain, gettingExpensive),
  pme: crossing(bargain, tooExpensive),
};

export const TESTED_PRICE = 219;
export const GG_LADDER: readonly number[] = [199, 249, 299, 333];
export const GG_DEMAND: readonly number[] = [0.6, 0.5, 0.3, 0.2];
export const GG_PEAK = 249;
