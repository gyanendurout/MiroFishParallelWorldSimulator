"use client";

import {
  Bar,
  BarChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";

import { usePrefersReducedMotion } from "@/components/shared/use-media-query";
import { formatPercent } from "@/lib/utils/format";

import type { DistributionRow } from "./bars-model";
import { ChartTooltipCard } from "./chart-tooltip";
import { VIZ } from "./palette";
import { divergingStack } from "./transforms";

export const SENTIMENT_BINS = [
  "Strongly negative",
  "Negative",
  "Neutral",
  "Positive",
  "Strongly positive",
] as const;
export const SENTIMENT_RANGES = [
  "−1 … −0.6",
  "−0.6 … −0.2",
  "−0.2 … +0.2",
  "+0.2 … +0.6",
  "+0.6 … +1",
] as const;
/** Texture classes for print and forced colours (app/globals.css, UI §7.4). */
const BIN_CLASS = ["viz-bin-neg", "viz-bin-neg", undefined, "viz-bin-pos", "viz-bin-pos"] as const;
const BINS = [0, 1, 2, 3, 4] as const;
const ROW_HEIGHT = 40;
const MIN_HEIGHT = 160;
const AXIS_PAD = 32;
const BAR_SIZE = 20;
type Corners = [number, number, number, number];
type ChartDatum = Readonly<{ label: string; n: number; hist: readonly number[] }>;

export const distributionHeight = (rows: number): number =>
  Math.max(MIN_HEIGHT, rows * ROW_HEIGHT + AXIS_PAD);

/** 4 px radius on the outer data ends only (UI §7.3). */
function radiusFor(bin: number, isRows: boolean): Corners {
  if (bin === 0) return isRows ? [4, 0, 0, 4] : [0, 0, 4, 4];
  if (bin === 4) return isRows ? [0, 4, 4, 0] : [4, 4, 0, 0];
  return [0, 0, 0, 0];
}

type TooltipProps = Readonly<{
  active?: boolean;
  payload?: TooltipContentProps["payload"];
  binLabels: readonly string[];
}>;

/** Per-row tooltip: every bin's share and count (UI §5.5). */
function DistributionTooltip({ active, payload, binLabels }: TooltipProps) {
  const row: ChartDatum | undefined = payload?.[0]?.payload;
  if (!active || !row) return null;
  const lines = binLabels.map((label, bin) => {
    const share = row.hist[bin] ?? 0;
    return {
      key: label,
      label,
      color: VIZ.sentiment[bin] ?? VIZ.other,
      value: `${formatPercent(share)} · ${Math.round(share * row.n)}`,
    };
  });
  return <ChartTooltipCard heading={row.label} rows={lines} />;
}

type DistributionChartProps = Readonly<{
  rows: readonly DistributionRow[];
  orientation?: "rows" | "columns";
  binLabels?: readonly string[];
  height?: number;
}>;

/** Diverging stacked bars centred on zero (neutral straddles it); 2 px surface gaps; outer ends rounded (UI §5.5). */
export function DistributionChart(props: DistributionChartProps) {
  const { rows, orientation = "rows", binLabels = SENTIMENT_BINS } = props;
  const animate = !usePrefersReducedMotion();
  const isRows = orientation === "rows";
  const data = rows.map((row) => ({
    label: row.label,
    n: row.n,
    hist: row.hist,
    ...Object.fromEntries(divergingStack(row.hist).map((s) => [`b${s.bin}`, [s.start, s.end]])),
  }));
  const valueAxis = { type: "number" as const, domain: [-1, 1], hide: true };
  const categoryAxis = {
    type: "category" as const,
    dataKey: "label",
    tickLine: false,
    axisLine: false,
    tick: { fill: "var(--foreground)", fontSize: 13 },
  };
  return (
    <ResponsiveContainer width="100%" height={props.height ?? distributionHeight(rows.length)}>
      <BarChart
        data={data}
        layout={isRows ? "vertical" : "horizontal"}
        barCategoryGap="28%"
        // The five bins are separate range bars; a gap of minus one bar overlays them on one line (their ranges
        // already place them end to end around zero) instead of grouping them side by side.
        barGap={-BAR_SIZE}
        margin={{ top: 8, right: 16, bottom: 4, left: 8 }}
      >
        {isRows ? <XAxis {...valueAxis} /> : <XAxis {...categoryAxis} />}
        {isRows ? <YAxis {...categoryAxis} width={120} /> : <YAxis {...valueAxis} />}
        {BINS.map((bin) => (
          <Bar
            key={bin}
            dataKey={`b${bin}`}
            name={binLabels[bin]}
            fill={VIZ.sentiment[bin]}
            stroke={VIZ.surface}
            strokeWidth={2}
            barSize={BAR_SIZE}
            radius={radiusFor(bin, isRows)}
            className={BIN_CLASS[bin]}
            isAnimationActive={animate}
          />
        ))}
        {isRows ? (
          <ReferenceLine x={0} stroke={VIZ.axis} />
        ) : (
          <ReferenceLine y={0} stroke={VIZ.axis} />
        )}
        <Tooltip
          cursor={false}
          content={(tooltip) => (
            <DistributionTooltip
              active={tooltip.active}
              payload={tooltip.payload}
              binLabels={binLabels}
            />
          )}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
