export type BandValue = Readonly<{
  median: number | null;
  p10: number | null;
  p90: number | null;
  n: number;
}>;
export type BandPoint = Readonly<{
  x: number;
  median: number | null;
  band: readonly [number, number] | null;
  n: number;
}>;
export type XY = Readonly<{ x: number; y: number | null }>;
export type ChartRow = {
  readonly x: number;
  readonly [key: string]: number | readonly [number, number] | null;
};
export type SortDirection = "ascending" | "descending";
export type DivergingSegment = Readonly<{ bin: number; start: number; end: number; share: number }>;
export type Point = Readonly<{ x: number; y: number }>;
type CellValue = number | readonly [number, number] | null;

const MIN_BAND_REPLICAS = 2;
const AVG_CHAR_EM = 0.56; // IBM Plex Sans averages about 0.56 em per character at 13 px
const DEFAULT_TEXT_PX = 13;

/** n < 2 or a missing quantile → no band (FR-REP-06). */
export function toBandPoint(x: number, value: BandValue): BandPoint {
  const { median, p10, p90, n } = value;
  const band =
    n >= MIN_BAND_REPLICAS && p10 !== null && p90 !== null ? ([p10, p90] as const) : null;
  return { x, median, band, n };
}

type SeriesColumns = Readonly<{
  id: string;
  points: readonly BandPoint[];
  replicas?: readonly (readonly XY[])[];
}>;

/** Recharts rows: one per x with `<id>` (median), `<id>__band` ([p10, p90]) and `<id>__r<k>` (one replica line each). */
export function mergeSeriesRows(series: readonly SeriesColumns[]): ChartRow[] {
  const rows = new Map<number, ChartRow>();
  const put = (x: number, key: string, value: CellValue) =>
    rows.set(x, { ...(rows.get(x) ?? { x }), [key]: value });
  for (const line of series) {
    for (const point of line.points) {
      put(point.x, line.id, point.median);
      put(point.x, `${line.id}__band`, point.band);
    }
    line.replicas?.forEach((replica, k) =>
      replica.forEach((point) => put(point.x, `${line.id}__r${k}`, point.y)),
    );
  }
  return [...rows.values()].toSorted((a, b) => a.x - b.x);
}

/** Five ordered bins (−−, −, 0, +, ++) around zero; the neutral bin straddles it (UI §5.5, §7.1). */
export function divergingStack(hist: readonly number[]): DivergingSegment[] {
  const [n2 = 0, n1 = 0, mid = 0, p1 = 0, p2 = 0] = hist;
  const half = mid / 2;
  return [
    { bin: 0, start: -(half + n1 + n2), end: -(half + n1), share: n2 },
    { bin: 1, start: -(half + n1), end: -half, share: n1 },
    { bin: 2, start: -half, end: half, share: mid },
    { bin: 3, start: half, end: half + p1, share: p1 },
    { bin: 4, start: half + p1, end: half + p1 + p2, share: p2 },
  ];
}

/** Linear interpolation on a polyline, clamped to its ends; null when there is no line. */
export function interpolateAt(points: readonly Point[], x: number): number | null {
  const sorted = points.toSorted((a, b) => a.x - b.x);
  const first = sorted[0];
  const last = sorted.at(-1);
  if (!first || !last) return null;
  if (x <= first.x) return first.y;
  if (x >= last.x) return last.y;
  const index = sorted.findIndex((point) => point.x >= x);
  const right = sorted[index];
  const left = sorted[index - 1];
  if (!right || !left) return null;
  return left.y + ((x - left.x) / (right.x - left.x)) * (right.y - left.y);
}

const naturalText = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const MISSING_CELLS = new Set(["", "—"]);
type SortCell = string | number | undefined;

const isMissing = (cell: SortCell): boolean =>
  cell === undefined ||
  (typeof cell === "number" ? Number.isNaN(cell) : MISSING_CELLS.has(cell.trim()));

function compareCells(left: SortCell, right: SortCell): number {
  if (typeof left === "number" && typeof right === "number") return left - right;
  return naturalText.compare(String(left), String(right));
}

/**
 * Table-twin sorting: numbers numerically, text naturally ("Day 2" before "Day 10"), missing cells ("—", empty)
 * last in either direction. Formatted columns sort by the raw field their column names in `sortKey`.
 */
export function sortRows<T extends Readonly<Record<string, string | number>>>(
  rows: readonly T[],
  key: string,
  direction: SortDirection,
): T[] {
  const sign = direction === "ascending" ? 1 : -1;
  return rows.toSorted((a, b) => {
    const left: SortCell = a[key];
    const right: SortCell = b[key];
    if (isMissing(left) || isMissing(right))
      return Number(isMissing(left)) - Number(isMissing(right));
    return sign * compareCells(left, right);
  });
}

/** Sparkline coordinates in a width × height box; missing values stay null so the path breaks there. */
export function sparklinePoints(
  values: readonly (number | null)[],
  width: number,
  height: number,
  inset = 2,
): (Point | null)[] {
  const known = values.filter((value): value is number => value !== null && Number.isFinite(value));
  const min = Math.min(...known);
  const max = Math.max(...known);
  const stepX = values.length > 1 ? (width - 2 * inset) / (values.length - 1) : 0;
  return values.map((value, i) => {
    if (value === null) return null;
    const y =
      max === min ? height / 2 : inset + (1 - (value - min) / (max - min)) * (height - 2 * inset);
    return { x: inset + i * stepX, y };
  });
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** SVG path for sparkline points: a gap (null) starts a new subpath. */
export function sparklinePath(points: readonly (Point | null)[]): string {
  return points.reduce(
    (path, point, i) =>
      point === null
        ? path
        : `${path}${points[i - 1] ? "L" : "M"}${round2(point.x)},${round2(point.y)}`,
    "",
  );
}

/** Rough label width for collision checks on end labels. */
export function estimateTextWidth(text: string, fontPx = DEFAULT_TEXT_PX): number {
  return Math.ceil(text.length * fontPx * AVG_CHAR_EM);
}
