"use client";

import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";

import { usePrefersReducedMotion } from "@/components/shared/use-media-query";

import { formatValue, type ValueUnit } from "./axis";
import type { BarTone, RankedBar } from "./bars-model";
import { ChartTooltipCard } from "./chart-tooltip";
import { VIZ } from "./palette";

const TONE_FILL: Record<BarTone, string> = {
  focus: VIZ.signal,
  context: VIZ.other,
  single: VIZ.world,
  faint: VIZ.grid,
};
const ROW_HEIGHT = 36;
const VERTICAL_PAD = 16;
const BAR_SIZE = 20;
const LABEL_WIDTH = 128;
const VALUE_MARGIN = 56;

export const rankedBarsHeight = (count: number): number => count * ROW_HEIGHT + VERTICAL_PAD;

type TooltipProps = Readonly<{
  active?: boolean;
  payload?: TooltipContentProps["payload"];
  unit: ValueUnit;
}>;

function RankedTooltip({ active, payload, unit }: TooltipProps) {
  const bar: RankedBar | undefined = payload?.[0]?.payload;
  if (!active || !bar) return null;
  const row = {
    key: bar.id,
    label: "share",
    value: formatValue(unit, bar.value),
    color: TONE_FILL[bar.tone],
  };
  return <ChartTooltipCard heading={bar.label} rows={[row]} />;
}

type RankedBarChartProps = Readonly<{
  bars: readonly RankedBar[];
  unit?: ValueUnit;
  height?: number;
}>;

/** Sorted horizontal bars ≤ 24 px with a 4 px data end; value at the tip in ink; one tooltip per bar (UI §5.5, §5.7). */
export function RankedBarChart({ bars, unit = "share", height }: RankedBarChartProps) {
  const animate = !usePrefersReducedMotion();
  return (
    <ResponsiveContainer width="100%" height={height ?? rankedBarsHeight(bars.length)}>
      <BarChart
        data={bars}
        layout="vertical"
        margin={{ top: 4, right: VALUE_MARGIN, bottom: 4, left: 8 }}
      >
        <XAxis type="number" domain={[0, "dataMax"]} hide />
        <YAxis
          type="category"
          dataKey="label"
          width={LABEL_WIDTH}
          tickLine={false}
          axisLine={false}
          tick={{ fill: "var(--foreground)", fontSize: 13 }}
        />
        <Bar dataKey="value" barSize={BAR_SIZE} radius={[0, 4, 4, 0]} isAnimationActive={animate}>
          {bars.map((bar) => (
            <Cell
              key={bar.id}
              fill={TONE_FILL[bar.tone]}
              stroke={bar.tone === "faint" ? VIZ.axis : "none"}
            />
          ))}
          <LabelList
            dataKey="value"
            position="right"
            formatter={(value) => formatValue(unit, Number(value))}
            fill="var(--foreground)"
            fontSize={12}
          />
        </Bar>
        <Tooltip
          cursor={false}
          content={(tooltip) => (
            <RankedTooltip active={tooltip.active} payload={tooltip.payload} unit={unit} />
          )}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
