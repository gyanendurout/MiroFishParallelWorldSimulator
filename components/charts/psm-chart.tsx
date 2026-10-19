"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";

import { useElementWidth } from "@/components/shared/use-element-width";
import { formatPercent, formatPrice } from "@/lib/utils/format";

import { niceTicks, thinTicksToFit, tickLabel } from "./axis";
import { ChartTooltipCard } from "./chart-tooltip";
import { EndLabels } from "./end-labels";
import type { EndLabelSpec } from "./label-layout";
import { seqColor, VIZ } from "./palette";
import {
  markerLabelPosition,
  psmMarkers,
  type PsmCurvePoint,
  type PsmMarker,
  type PsmPoints,
} from "./price-model";

/** PD-19: ordinal world ramp, light → dark from too cheap to too expensive; end labels always on (relief rule). */
export const PSM_LINES = [
  { key: "tooCheap", label: "Too cheap", color: seqColor(3) },
  { key: "bargain", label: "Bargain", color: seqColor(4) },
  { key: "gettingExpensive", label: "Getting expensive", color: seqColor(6) },
  { key: "tooExpensive", label: "Too expensive", color: seqColor(7) },
] as const;

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 12 };
const SHARE_TICKS = [0, 0.25, 0.5, 0.75, 1];
const END_LABEL_MARGIN = 132;
const COMPACT_RIGHT_MARGIN = 16;
const COMPACT_BELOW_PX = 480;
const MIN_TICK_GAP_PX = 56;
const Y_AXIS_WIDTH = 44;
const LABEL_TEXT = {
  fill: "var(--foreground)",
  fontSize: 12,
  stroke: VIZ.surface,
  strokeWidth: 3,
  strokeLinejoin: "round",
  paintOrder: "stroke",
} as const;

/** The four curve names at the last price (relief rule: PSM end labels are always on). */
function endLabels(curves: readonly PsmCurvePoint[]): EndLabelSpec[] {
  const last = curves.at(-1);
  if (!last) return [];
  return PSM_LINES.map((line) => ({
    key: line.key,
    text: line.label,
    x: last.price,
    value: last[line.key],
  }));
}

/** Signal dots with a surface ring; labels alternate above and below in price order and turn inward at the edges. */
function renderMarkers(markers: readonly PsmMarker[]) {
  return markers
    .toSorted((a, b) => a.price - b.price)
    .map((marker, index) => (
      <ReferenceDot
        key={marker.key}
        x={marker.price}
        y={marker.share}
        r={4}
        fill={VIZ.signal}
        stroke={VIZ.surface}
        strokeWidth={2}
        ifOverflow="visible"
        label={{
          ...LABEL_TEXT,
          value: marker.label,
          position: markerLabelPosition(index, marker.share),
        }}
      />
    ));
}

type TooltipProps = Readonly<{ active?: boolean; payload?: TooltipContentProps["payload"] }>;

function PsmTooltip({ active, payload }: TooltipProps) {
  const point: PsmCurvePoint | undefined = payload?.[0]?.payload;
  if (!active || !point) return null;
  const rows = PSM_LINES.map((line) => ({
    key: line.key,
    label: line.label,
    color: line.color,
    value: formatPercent(point[line.key]),
  }));
  return <ChartTooltipCard heading={formatPrice(point.price)} rows={rows} />;
}

type PsmChartProps = Readonly<{
  curves: readonly PsmCurvePoint[];
  points: PsmPoints;
  testedPrice?: number;
  height?: number;
}>;

type AxesInput = Readonly<{ domain: readonly [number, number]; ticks: readonly number[] }>;

function renderAxes({ domain, ticks }: AxesInput) {
  return [
    <CartesianGrid key="grid" vertical={false} stroke={VIZ.grid} />,
    <XAxis
      key="x"
      dataKey="price"
      type="number"
      domain={[domain[0], domain[1]]}
      ticks={[...ticks]}
      interval={0}
      tickFormatter={(value: number) => formatPrice(value)}
      stroke={VIZ.axis}
      tick={AXIS_TICK}
      tickLine={false}
    />,
    <YAxis
      key="y"
      domain={[0, 1]}
      ticks={SHARE_TICKS}
      tickFormatter={(value: number) => tickLabel("share", value)}
      width={Y_AXIS_WIDTH}
      axisLine={false}
      tickLine={false}
      tick={AXIS_TICK}
    />,
  ];
}

/** The acceptable range PMC–PME as a world-wash band and the tested price as a labelled hairline. */
function renderRange(points: PsmPoints, testedPrice?: number) {
  return [
    points.pmc !== null && points.pme !== null ? (
      <ReferenceArea
        key="range"
        x1={points.pmc}
        x2={points.pme}
        fill={VIZ.worldWash}
        fillOpacity={1}
      />
    ) : null,
    testedPrice === undefined ? null : (
      <ReferenceLine
        key="tested"
        x={testedPrice}
        stroke={VIZ.axis}
        label={{
          ...LABEL_TEXT,
          value: `tested ${formatPrice(testedPrice)}`,
          position: "insideTopRight",
        }}
      />
    ),
  ];
}

/** Round price ticks inside the curve range, thinned to the plot's measured width. */
function priceTicks(domain: readonly [number, number], plotWidth: number): number[] {
  const ticks = niceTicks(domain[0], domain[1])
    .filter((tick) => tick >= domain[0] && tick <= domain[1])
    .map((value) => ({ value, label: formatPrice(value) }));
  return thinTicksToFit(ticks, domain, plotWidth, MIN_TICK_GAP_PX).map((tick) => tick.value);
}

/**
 * UI §11.6: four cumulative lines, acceptable range PMC–PME as a world-wash band, signal markers, tested-price
 * hairline. End labels are always on (relief rule): in the right margin, or inside plots under 480 px so the plot keeps
 * its width.
 */
export function PsmChart({ curves, points, testedPrice, height = 320 }: PsmChartProps) {
  const [sizeRef, width] = useElementWidth<HTMLDivElement>();
  const compact = width > 0 && width < COMPACT_BELOW_PX;
  const right = compact ? COMPACT_RIGHT_MARGIN : END_LABEL_MARGIN;
  const prices = curves.map((curve) => curve.price);
  // ChartFigure's empty state still mounts its children: with no curves keep the space and draw nothing.
  if (prices.length === 0) return <div ref={sizeRef} className="w-full" style={{ height }} />;
  const domain = [Math.min(...prices), Math.max(...prices)] as const;
  const ticks = priceTicks(domain, Math.max(0, width - Y_AXIS_WIDTH - right));
  return (
    <div ref={sizeRef} className="w-full">
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={curves} margin={{ top: 24, right, bottom: 4, left: 0 }} accessibilityLayer>
          {renderAxes({ domain, ticks })}
          {renderRange(points, testedPrice)}
          {PSM_LINES.map((line) => (
            <Line
              key={line.key}
              dataKey={line.key}
              name={line.label}
              stroke={line.color}
              strokeWidth={2}
              strokeLinejoin="round"
              dot={false}
              isAnimationActive={false}
            />
          ))}
          <EndLabels labels={endLabels(curves)} placement={compact ? "inside" : "margin"} />
          {renderMarkers(psmMarkers(curves, points))}
          <Tooltip
            cursor={{ stroke: VIZ.axis }}
            content={(tooltip) => <PsmTooltip active={tooltip.active} payload={tooltip.payload} />}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
