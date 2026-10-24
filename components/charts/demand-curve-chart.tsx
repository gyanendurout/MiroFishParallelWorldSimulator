"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";

import { useElementWidth } from "@/components/shared/use-element-width";
import { formatPercent, formatPrice } from "@/lib/utils/format";

import { thinTicksToFit, tickLabel } from "./axis";
import { ChartTooltipCard } from "./chart-tooltip";
import { seqColor, singleSeriesColor, VIZ, type SurfaceKind } from "./palette";
import { revenueRows, type DemandRow } from "./price-model";

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 12 };
const SHARE_TICKS = [0, 0.25, 0.5, 0.75, 1];
const Y_AXIS_WIDTH = 44; // both panels keep the same gutter so their price positions line up
const DEMAND_HEIGHT = 180;
const REVENUE_HEIGHT = 120;
const BAR_SIZE = 20;
const X_PADDING = { left: 24, right: 24 };
const RIGHT_MARGIN = 24;
/** Right margin plus both axis paddings: the price axis is this much narrower than the chart. */
const PLOT_SIDE_PX = RIGHT_MARGIN + X_PADDING.left + X_PADDING.right;
const MIN_TICK_GAP_PX = 48; // "$333" at 12 px plus breathing room

type TooltipProps = Readonly<{
  active?: boolean;
  payload?: TooltipContentProps["payload"];
  ink: string;
}>;

function DemandTooltip({ active, payload, ink }: TooltipProps) {
  const row: DemandRow | undefined = payload?.[0]?.payload;
  if (!active || !row) return null;
  const rows = [
    { key: "d", label: "would buy", value: formatPercent(row.demand), color: ink },
    { key: "r", label: "revenue index", value: String(row.revenue), color: seqColor(5) },
  ];
  return <ChartTooltipCard heading={formatPrice(row.price)} rows={rows} />;
}

type DemandCurveChartProps = Readonly<{
  ladder: readonly number[];
  demand: readonly number[];
  revenueMaxPrice: number | null;
  testedPrice?: number;
  surface?: SurfaceKind;
}>;

/** The shared price axis: every ladder price is a tick until they would collide at the measured width. */
function priceAxis(ladder: readonly number[], width: number) {
  const domain = [ladder[0] ?? 0, ladder.at(-1) ?? 1] as const;
  const plotWidth = Math.max(0, width - Y_AXIS_WIDTH - PLOT_SIDE_PX);
  const ticks = thinTicksToFit(
    ladder.map((value) => ({ value, label: formatPrice(value) })),
    domain,
    plotWidth,
    MIN_TICK_GAP_PX,
  ).map((tick) => tick.value);
  return {
    dataKey: "price",
    type: "number" as const,
    domain: [domain[0], domain[1]],
    ticks,
    interval: 0,
    tickFormatter: (value: number) => formatPrice(value),
    stroke: VIZ.axis,
    tick: AXIS_TICK,
    tickLine: false,
    padding: X_PADDING,
  };
}

type PanelProps = Readonly<{
  rows: readonly DemandRow[];
  xAxis: ReturnType<typeof priceAxis>;
  ink: string;
  testedPrice?: number;
}>;

const testedLine = (price?: number) =>
  price === undefined ? null : <ReferenceLine x={price} stroke={VIZ.axis} />;

function DemandPanel({ rows, xAxis, ink, testedPrice }: PanelProps) {
  return (
    <ResponsiveContainer width="100%" height={DEMAND_HEIGHT}>
      <LineChart
        data={[...rows]}
        margin={{ top: 8, right: RIGHT_MARGIN, bottom: 8, left: 0 }}
        accessibilityLayer
      >
        <CartesianGrid vertical={false} stroke={VIZ.grid} />
        {/* price labels sit under the lower panel only; this axis keeps the shared line and positions */}
        <XAxis {...xAxis} tick={false} height={8} />
        <YAxis
          domain={[0, 1]}
          ticks={SHARE_TICKS}
          tickFormatter={(value: number) => tickLabel("share", value)}
          width={Y_AXIS_WIDTH}
          axisLine={false}
          tickLine={false}
          tick={AXIS_TICK}
        />
        {testedLine(testedPrice)}
        <Line
          dataKey="demand"
          stroke={ink}
          strokeWidth={2}
          dot={{ r: 4, fill: ink, stroke: VIZ.surface, strokeWidth: 2 }}
          isAnimationActive={false}
        />
        <Tooltip
          cursor={{ stroke: VIZ.axis }}
          content={(tooltip) => (
            <DemandTooltip active={tooltip.active} payload={tooltip.payload} ink={ink} />
          )}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

function RevenuePanel({ rows, xAxis, ink, testedPrice }: PanelProps) {
  return (
    <ResponsiveContainer width="100%" height={REVENUE_HEIGHT}>
      <BarChart data={[...rows]} margin={{ top: 4, right: RIGHT_MARGIN, bottom: 0, left: 0 }}>
        <XAxis {...xAxis} />
        <YAxis
          domain={[0, 100]}
          width={Y_AXIS_WIDTH}
          tick={false}
          axisLine={false}
          tickLine={false}
        />
        {testedLine(testedPrice)}
        <Bar dataKey="revenue" barSize={BAR_SIZE} radius={[4, 4, 0, 0]} isAnimationActive={false}>
          {rows.map((row) => (
            <Cell key={row.price} fill={row.isPeak ? VIZ.signal : seqColor(5)} />
          ))}
        </Bar>
        <Tooltip
          cursor={false}
          content={(tooltip) => (
            <DemandTooltip active={tooltip.active} payload={tooltip.payload} ink={ink} />
          )}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

/**
 * UI §11.6: two panels sharing the price axis (never a dual axis): demand D(p) with markers at the ladder prices on
 * top, revenue index p·D(p) as columns below with the peak in signal; the tested price is a hairline in both.
 */
export function DemandCurveChart(props: DemandCurveChartProps) {
  const { ladder, demand, revenueMaxPrice, testedPrice, surface = "paper" } = props;
  const [sizeRef, width] = useElementWidth<HTMLDivElement>();
  const panel = {
    rows: revenueRows(ladder, demand, revenueMaxPrice),
    xAxis: priceAxis(ladder, width),
    ink: singleSeriesColor(surface),
    testedPrice,
  };
  return (
    <div ref={sizeRef} className="flex flex-col gap-2">
      <p className="text-sm font-medium">Would buy at price (D(p), % of agents)</p>
      <DemandPanel {...panel} />
      <p className="text-sm font-medium">
        Revenue index p·D(p)
        {revenueMaxPrice === null ? "" : ` · revenue peak ${formatPrice(revenueMaxPrice)}`}
      </p>
      <RevenuePanel {...panel} />
    </div>
  );
}
