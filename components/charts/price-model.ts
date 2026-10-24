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

const PERCENT = 100;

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

/** Within this share of 0% or 100% a marker label turns inward instead of alternating. */
const MARKER_EDGE_SHARE = 0.12;

/**
 * Marker labels alternate above and below in price order so close neighbours stay legible; a marker near 0% labels
 * above (clear of the price axis) and one near 100% below (inside the plot).
 */
export function markerLabelPosition(index: number, share: number): "top" | "bottom" {
  if (share < MARKER_EDGE_SHARE) return "top";
  if (share > 1 - MARKER_EDGE_SHARE) return "bottom";
  return index % 2 === 0 ? "top" : "bottom";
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
