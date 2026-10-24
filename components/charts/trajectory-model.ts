import type { TableColumn, TableRow } from "@/components/shared/table-format";

import { formatBandRange, formatValue, type ValueUnit } from "./axis";
import type { ChartTable } from "./data-table";
import { END_LABEL_FONT_PX, END_LABEL_GAP, type EndLabelSpec } from "./label-layout";
import { needsDirectLabel } from "./palette";
import { estimateTextWidth, type BandPoint, type XY } from "./transforms";

const END_LABEL_PAD = 8;
const MIN_RIGHT_MARGIN = 16;
/** Above this many series end labels would collide, so only relief-rule colours keep theirs (UI §3.3). */
export const MAX_LABELLED_SERIES = 4;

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

// Raw values ride along in the row under `<key>__sort` so formatted columns sort by number, not text.
const sortField = (key: string): string => `${key}__sort`;

function tableColumns(series: readonly TrajectorySeries[]): TableColumn[] {
  const column = (key: string, label: string, numeric?: true): TableColumn => ({
    key,
    label,
    ...(numeric ? { numeric } : {}),
    sortKey: sortField(key),
  });
  return [
    column("x", "Time"),
    ...series.flatMap((line) => [
      column(line.id, line.label, true),
      ...(hasBand(line) ? [column(`${line.id}__band`, `${line.label} 10–90%`)] : []),
    ]),
  ];
}

type Cell = [string, string | number];

/** Display cells for one series at x, plus the raw sort values that exist (a missing value sorts last). */
function rowCells(line: TrajectorySeries, x: number, unit: ValueUnit): Cell[] {
  const point = line.points.find((candidate) => candidate.x === x);
  const median = point?.median ?? null;
  const medianCells: Cell[] = [
    [line.id, formatValue(unit, median)],
    ...(median === null ? [] : [[sortField(line.id), median] as Cell]),
  ];
  if (!hasBand(line)) return medianCells;
  const bandKey = `${line.id}__band`;
  if (!point?.band) return [...medianCells, [bandKey, "—"]];
  const [low, high] = point.band;
  return [...medianCells, [bandKey, formatBandRange(unit, low, high)], [sortField(bandKey), low]];
}

/** Table twin of a trajectory: one row per x, a median column and (when banded) a 10–90% column per series. */
export function trajectoryTable({ caption, unit, labelX, series }: TableInput): ChartTable {
  const xs = [...new Set(series.flatMap((line) => line.points.map((point) => point.x)))].toSorted(
    (a, b) => a - b,
  );
  const rows: TableRow[] = xs.map((x) =>
    Object.fromEntries<string | number>([
      ["x", labelX(x)],
      [sortField("x"), x],
      ...series.flatMap((line) => rowCells(line, x, unit)),
    ]),
  );
  return { caption, columns: tableColumns(series), rows };
}

/** Direct label at a line's end, "Club players 58%": the name is never dropped (UI §7.2 direct labels). */
export function endLabelText(label: string, value: number, unit: ValueUnit): string {
  return `${label} ${formatValue(unit, value)}`;
}

/** One end label per series, anchored at its last known point (a live line ends before the domain does). */
export function endLabelSpecs(
  series: readonly TrajectorySeries[],
  unit: ValueUnit,
): EndLabelSpec[] {
  return series.flatMap((line) => {
    const last = line.points.findLast((point) => point.median !== null);
    if (!last || last.median === null) return [];
    const text = endLabelText(line.label, last.median, unit);
    return [{ key: line.id, text, x: last.x, value: last.median }];
  });
}

/**
 * The series that get end labels: all of them up to four; beyond that only the sub-3:1 slots, which the relief rule
 * says must always be labelled directly (context lines are drawn in viz-other, so they never qualify).
 */
export function labelledSeries(series: readonly TrajectorySeries[]): readonly TrajectorySeries[] {
  if (series.length <= MAX_LABELLED_SERIES) return series;
  return series.filter((line) => line.role !== "context" && needsDirectLabel(line.color));
}

/** Right plot margin wide enough for the longest end label, so none is clipped at the chart edge. */
export function endLabelMargin(series: readonly TrajectorySeries[], unit: ValueUnit): number {
  const widths = endLabelSpecs(series, unit).map(
    (label) => estimateTextWidth(label.text, END_LABEL_FONT_PX) + END_LABEL_GAP + END_LABEL_PAD,
  );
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
