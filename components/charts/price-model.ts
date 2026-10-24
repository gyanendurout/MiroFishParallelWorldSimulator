import type { TableColumn, TableRow } from "@/components/shared/table-format";
import { formatPercent, formatPrice } from "@/lib/utils/format";

import type { ChartTable } from "./data-table";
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

type PsmCurveKey = Exclude<keyof PsmCurvePoint, "price">;
/** The four cumulative curves in ramp order (psm-chart.tsx adds their colours). */
export const PSM_CURVE_LABELS: readonly Readonly<{ key: PsmCurveKey; label: string }>[] = [
  { key: "tooCheap", label: "Too cheap" },
  { key: "bargain", label: "Bargain" },
  { key: "gettingExpensive", label: "Getting expensive" },
  { key: "tooExpensive", label: "Too expensive" },
];
const PSM_POINT_NAMES: Readonly<Record<PsmMarkerKey, string>> = {
  PMC: "PMC · point of marginal cheapness",
  OPP: "OPP · optimal price point",
  IPP: "IPP · indifference price point",
  PME: "PME · point of marginal expensiveness",
};
const RANGE_NOTE = "Acceptable range (PMC–PME)";
const sortField = (key: string): string => `${key}__sort`;

function psmRow(
  price: number,
  shares: Readonly<Record<PsmCurveKey, number | null>>,
  point: string,
): TableRow {
  return Object.fromEntries<string | number>([
    ["price", formatPrice(price)],
    [sortField("price"), price],
    ...PSM_CURVE_LABELS.flatMap(({ key }) => {
      const share = shares[key];
      return share === null
        ? [[key, "—"] as const]
        : [[key, formatPercent(share)] as const, [sortField(key), share] as const];
    }),
    ["point", point],
  ]);
}

/** Curve shares interpolated at a computed point's price, so its table row reads like the curve rows. */
function sharesAt(
  curves: readonly PsmCurvePoint[],
  price: number,
): Record<PsmCurveKey, number | null> {
  const entries = PSM_CURVE_LABELS.map(({ key }) => [
    key,
    interpolateAt(
      curves.map((curve) => ({ x: curve.price, y: curve[key] })),
      price,
    ),
  ]);
  return Object.fromEntries(entries) as Record<PsmCurveKey, number | null>;
}

/**
 * Table twin of the PSM chart: the curve rows with the computed points (PMC, OPP, IPP, PME) interleaved by price,
 * then the acceptable range PMC–PME as the last row. Raw values ride in `__sort` fields for sorting and export.
 */
export function psmTable(curves: readonly PsmCurvePoint[], points: PsmPoints): ChartTable {
  const curveRows = curves.map((curve) => ({
    price: curve.price,
    row: psmRow(curve.price, curve, ""),
  }));
  const pointRows = psmMarkers(curves, points).map((marker) => ({
    price: marker.price,
    row: psmRow(marker.price, sharesAt(curves, marker.price), PSM_POINT_NAMES[marker.key]),
  }));
  const rows = [...curveRows, ...pointRows]
    .toSorted((a, b) => a.price - b.price)
    .map((entry) => entry.row);
  const range =
    points.pmc === null || points.pme === null
      ? []
      : [
          {
            price: `${formatPrice(points.pmc)}–${formatPrice(points.pme)}`,
            [sortField("price")]: points.pmc,
            point: RANGE_NOTE,
          },
        ];
  const columns: TableColumn[] = [
    { key: "price", label: "Price", numeric: true, sortKey: sortField("price") },
    ...PSM_CURVE_LABELS.map(({ key, label }) => ({
      key,
      label,
      numeric: true,
      sortKey: sortField(key),
    })),
    { key: "point", label: "Point" },
  ];
  return { caption: "Price sensitivity curves and points", columns, rows: [...rows, ...range] };
}

/** Table twin of the Gabor-Granger chart with a Peak column marking the revenue-maximising price. */
export function demandTable(rows: readonly DemandRow[]): ChartTable {
  return {
    caption: "Gabor-Granger ladder",
    columns: [
      { key: "price", label: "Price", numeric: true, sortKey: sortField("price") },
      { key: "demand", label: "Would buy", numeric: true, sortKey: sortField("demand") },
      { key: "revenue", label: "Revenue index", numeric: true },
      { key: "peak", label: "Peak" },
    ],
    rows: rows.map((row) => ({
      price: formatPrice(row.price),
      [sortField("price")]: row.price,
      demand: formatPercent(row.demand),
      [sortField("demand")]: row.demand,
      revenue: row.revenue,
      peak: row.isPeak ? "Peak" : "",
    })),
  };
}
