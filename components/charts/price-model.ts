import { formatPrice } from "@/lib/utils/format";

import { interpolateAt } from "./transforms";

export type PsmCurvePoint = Readonly<{
  price: number;
  tooCheap: number;
  bargain: number;
  gettingExpensive: number;
  tooExpensive: number;
}>;
export type PsmPoints = Readonly<{
  pmc: number | null;
  opp: number | null;
  ipp: number | null;
  pme: number | null;
}>;
export type PsmMarkerKey = "PMC" | "OPP" | "IPP" | "PME";
export type PsmMarker = Readonly<{
  key: PsmMarkerKey;
  price: number;
  share: number;
  label: string;
}>;
export type DemandRow = Readonly<{
  price: number;
  demand: number;
  revenue: number;
  isPeak: boolean;
}>;
type LabelValue = Readonly<{ key: string; value: number }>;

const PERCENT = 100;
const PRECISION = 1e4;

/**
 * Each point sits on the falling curve of its crossing (GLOSSARY: PMC = too cheap × getting expensive, OPP = too
 * cheap × too expensive, IPP = bargain × getting expensive, PME = too expensive × bargain).
 */
const MARKER_CURVE = { PMC: "tooCheap", OPP: "tooCheap", IPP: "bargain", PME: "bargain" } as const;

/** The four PSM points as markers on their curves, labelled "OPP $214"; points the panel could not compute are skipped. */
export function psmMarkers(curves: readonly PsmCurvePoint[], points: PsmPoints): PsmMarker[] {
  const entries = [
    ["PMC", points.pmc],
    ["OPP", points.opp],
    ["IPP", points.ipp],
    ["PME", points.pme],
  ] as const;
  return entries.flatMap(([key, price]) => {
    if (price === null) return [];
    const line = curves.map((curve) => ({ x: curve.price, y: curve[MARKER_CURVE[key]] }));
    const share = interpolateAt(line, price);
    return share === null
      ? []
      : [{ key, price, share, label: `${key} ${formatPrice(Math.round(price))}` }];
  });
}

/** Gabor-Granger revenue index: p·D(p) scaled so the peak is 100; the engine's revenue-maximising price is flagged. */
export function revenueRows(
  ladder: readonly number[],
  demand: readonly number[],
  revenueMaxPrice: number | null,
): DemandRow[] {
  const raw = ladder.map((price, i) => price * (demand[i] ?? 0));
  const peak = Math.max(0, ...raw);
  return ladder.map((price, i) => ({
    price,
    demand: demand[i] ?? 0,
    revenue: peak > 0 ? Math.round(((raw[i] ?? 0) / peak) * PERCENT) : 0,
    isPeak: price === revenueMaxPrice,
  }));
}

/** Label positions (same units as the values) at least `minGap` apart, in value order; crowded labels move up. */
export function spreadLabels(
  labels: readonly LabelValue[],
  minGap: number,
): Record<string, number> {
  const placed = labels
    .toSorted((a, b) => a.value - b.value)
    .reduce<LabelValue[]>((acc, label) => {
      const previous = acc.at(-1);
      const crowded = previous !== undefined && label.value - previous.value < minGap;
      return [...acc, { key: label.key, value: crowded ? previous.value + minGap : label.value }];
    }, []);
  return Object.fromEntries(
    placed.map((label) => [label.key, Math.round(label.value * PRECISION) / PRECISION]),
  );
}
