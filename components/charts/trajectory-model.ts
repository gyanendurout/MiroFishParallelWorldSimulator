import type { TableColumn, TableRow } from "@/components/shared/table-format";

import { formatBandRange, formatValue, type ValueUnit } from "./axis";
import type { ChartTable } from "./data-table";
import { estimateTextWidth, type BandPoint, type XY } from "./transforms";

export const END_LABEL_FONT_PX = 12;
export const END_LABEL_GAP = 8;
const END_LABEL_PAD = 8;
const MIN_RIGHT_MARGIN = 16;

export type TrajectorySeries = Readonly<{
  id: string;
  label: string;
  color: string;
  points: readonly BandPoint[];
  /** Emphasis form: the focused variant keeps its colour, context series draw in viz-other (UI §7.2). */
  role?: "focus" | "context";
  /** One 1 px viz-other line per replica when "Show replicas" is on (UI §11.3). */
  replicas?: readonly (readonly XY[])[];
}>;

type TableInput = Readonly<{
  caption: string;
  unit: ValueUnit;
  labelX: (x: number) => string;
  series: readonly TrajectorySeries[];
}>;

const hasBand = (line: TrajectorySeries): boolean => line.points.some((point) => point.band);

function tableColumns(series: readonly TrajectorySeries[]): TableColumn[] {
  return [
    { key: "x", label: "Time" },
    ...series.flatMap((line) => [
      { key: line.id, label: line.label, numeric: true },
      ...(hasBand(line) ? [{ key: `${line.id}__band`, label: `${line.label} 10–90%` }] : []),
    ]),
  ];
}

function rowCells(line: TrajectorySeries, x: number, unit: ValueUnit): [string, string][] {
  const point = line.points.find((candidate) => candidate.x === x);
  const median: [string, string] = [line.id, formatValue(unit, point?.median ?? null)];
  if (!hasBand(line)) return [median];
  const band = point?.band ? formatBandRange(unit, point.band[0], point.band[1]) : "—";
  return [median, [`${line.id}__band`, band]];
}

/** Table twin of a trajectory: one row per x, a median column and (when banded) a 10–90% column per series. */
export function trajectoryTable({ caption, unit, labelX, series }: TableInput): ChartTable {
  const xs = [...new Set(series.flatMap((line) => line.points.map((point) => point.x)))].toSorted(
    (a, b) => a - b,
  );
  const rows: TableRow[] = xs.map((x) =>
    Object.fromEntries<string>([
      ["x", labelX(x)],
      ...series.flatMap((line) => rowCells(line, x, unit)),
    ]),
  );
  return { caption, columns: tableColumns(series), rows };
}

/** Direct label at a line's end: "Club players 58%"; only the value in a narrow plot (the legend names it). */
export function endLabelText(
  label: string,
  value: number,
  unit: ValueUnit,
  compact: boolean,
): string {
  const formatted = formatValue(unit, value);
  return compact ? formatted : `${label} ${formatted}`;
}

const lastMedian = (line: TrajectorySeries): number | null =>
  line.points.findLast((point) => point.median !== null)?.median ?? null;

/** Right plot margin wide enough for the longest end label, so none is clipped at the chart edge. */
export function endLabelMargin(
  series: readonly TrajectorySeries[],
  unit: ValueUnit,
  compact: boolean,
): number {
  const widths = series.flatMap((line) => {
    const value = lastMedian(line);
    if (value === null) return [];
    const text = endLabelText(line.label, value, unit, compact);
    return [estimateTextWidth(text, END_LABEL_FONT_PX) + END_LABEL_GAP + END_LABEL_PAD];
  });
  return Math.max(MIN_RIGHT_MARGIN, ...widths);
}

/** Where the "Neutral" baseline label goes: on the side of zero the line does not start on. */
export function zeroLabelSide(series: readonly TrajectorySeries[]): "below" | "above" {
  const first = series
    .flatMap((line) => line.points)
    .toSorted((a, b) => a.x - b.x)
    .find((point) => point.median !== null);
  return (first?.median ?? 0) >= 0 ? "below" : "above";
}
