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
  const change = only.last.y - only.first.y;
  const from = labelX(only.first.x);
  const to = labelX(only.last.x);
  if (Math.abs(change) < STEADY[unit]) {
    return `${metric} held steady at ${formatValue(unit, only.last.y)} from ${from} to ${to}.`;
  }
  const verb = change > 0 ? "rose" : "fell";
  return `${metric} ${verb} from ${formatValue(unit, only.first.y)} on ${from} to ${formatValue(unit, only.last.y)} on ${to}.`;
}

/** One-sentence finding for aria-describedby (UI §7.4), e.g. "Awareness rose from 8.0% on Day 1 to 41% on Day 7." */
export function describeTrajectory(input: DescribeInput): string {
  const { metric, unit, labelX } = input;
  const withData = input.series.flatMap((line) => ends(line) ?? []);
  const [only] = withData;
  if (!only) return `${metric}: no data yet.`;
  if (withData.length === 1) return describeOne(input, only);
  const ranked = withData.toSorted((a, b) => b.last.y - a.last.y);
  const top = ranked[0];
  const bottom = ranked.at(-1);
  if (!top || !bottom) return `${metric}: no data yet.`;
  return `${metric} on ${labelX(top.last.x)}: ${top.label} led at ${formatValue(unit, top.last.y)}; ${bottom.label} was lowest at ${formatValue(unit, bottom.last.y)}.`;
}
