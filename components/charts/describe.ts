import { formatValue, type ValueUnit } from "./axis";
import type { XY } from "./transforms";

export type DescribedSeries = Readonly<{ label: string; points: readonly XY[] }>;
type Known = Readonly<{ x: number; y: number }>;
type Ends = Readonly<{ label: string; first: Known; last: Known }>;
type DescribeInput = Readonly<{
  metric: string;
  unit: ValueUnit;
  series: readonly DescribedSeries[];
  labelX: (x: number) => string;
}>;

/** Changes smaller than this read as "held steady". */
const STEADY: Record<ValueUnit, number> = { share: 0.01, score: 0.02, usd: 1, count: 1, index: 1 };

function ends(line: DescribedSeries): Ends | null {
  const known = line.points.filter((point): point is Known => point.y !== null);
  const first = known[0];
  const last = known.at(-1);
  return first && last ? { label: line.label, first, last } : null;
}

function describeOne({ metric, unit, labelX }: DescribeInput, only: Ends): string {
  const to = labelX(only.last.x);
  // After the first round there is one point: a value, not a trend.
  if (only.first.x === only.last.x)
    return `${metric} was ${formatValue(unit, only.last.y)} on ${to}.`;
  const change = only.last.y - only.first.y;
  const from = labelX(only.first.x);
  if (Math.abs(change) < STEADY[unit]) {
    return `${metric} held steady at ${formatValue(unit, only.last.y)} from ${from} to ${to}.`;
  }
  const verb = change > 0 ? "rose" : "fell";
  return `${metric} ${verb} from ${formatValue(unit, only.first.y)} on ${from} to ${formatValue(unit, only.last.y)} on ${to}.`;
}

/** Leader and laggard by last value; each on its own day when the series end on different days (one runs behind). */
function describeMany({ metric, unit, labelX }: DescribeInput, lines: readonly Ends[]): string {
  const ranked = lines.toSorted((a, b) => b.last.y - a.last.y);
  const top = ranked[0];
  const bottom = ranked.at(-1);
  if (!top || !bottom) return `${metric}: no data yet.`;
  const sameDay = lines.every((line) => line.last.x === top.last.x);
  const topValue = formatValue(unit, top.last.y);
  if (sameDay && topValue === formatValue(unit, bottom.last.y)) {
    const all = lines.length === 2 ? "both series" : `all ${lines.length} series`;
    return `${metric} on ${labelX(top.last.x)}: ${all} were level at ${topValue}.`;
  }
  const lowest = `${bottom.label} was lowest at ${formatValue(unit, bottom.last.y)}`;
  if (sameDay)
    return `${metric} on ${labelX(top.last.x)}: ${top.label} led at ${topValue}; ${lowest}.`;
  return `${metric}: ${top.label} led at ${topValue} on ${labelX(top.last.x)}; ${lowest} on ${labelX(bottom.last.x)}.`;
}

/** One-sentence finding for aria-describedby (UI §7.4), e.g. "Awareness rose from 8.0% on Day 1 to 41% on Day 7." */
export function describeTrajectory(input: DescribeInput): string {
  const withData = input.series.flatMap((line) => ends(line) ?? []);
  const [only] = withData;
  if (!only) return `${input.metric}: no data yet.`;
  return withData.length === 1 ? describeOne(input, only) : describeMany(input, withData);
}
