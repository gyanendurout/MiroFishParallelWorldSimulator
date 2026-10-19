"use client";

import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";

import { useElementWidth } from "@/components/shared/use-element-width";
import { usePrefersReducedMotion } from "@/components/shared/use-media-query";

import {
  formatBandRange,
  formatValue,
  thinTicksToFit,
  tickLabel,
  valueDomain,
  valueTicks,
  type Tick,
  type ValueUnit,
} from "./axis";
import { ChartTooltipCard } from "./chart-tooltip";
import { VIZ } from "./palette";
import {
  END_LABEL_FONT_PX,
  END_LABEL_GAP,
  endLabelMargin,
  endLabelText,
  zeroLabelSide,
  type TrajectorySeries,
} from "./trajectory-model";
import { mergeSeriesRows, type ChartRow } from "./transforms";

export type TrajectoryAnnotation = Readonly<{ x: number; label: string }>;
export type TrajectoryChartProps = Readonly<{
  series: readonly TrajectorySeries[];
  unit: ValueUnit;
  xDomain: readonly [number, number];
  xTicks: readonly Tick[];
  formatX: (x: number) => string;
  annotations?: readonly TrajectoryAnnotation[];
  playheadX?: number;
  height?: number;
  bands?: "auto" | "none";
  zeroBaseline?: boolean;
  showReplicas?: boolean;
}>;

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 12 };
const MAX_LABELLED_SERIES = 4;
const COMPACT_BELOW_PX = 480; // narrower plots label line ends with the value only
const UNLABELLED_RIGHT_MARGIN = 16;
const Y_AXIS_WIDTH = 44;
const MIN_TICK_GAP_PX = 64; // "Day 10" at 12 px plus breathing room
const EXTEND_MS = 320; // --dur-4: a live chart extends by one round (UI §3.8)

/** UI §11.3: up to 2 series show bands; 3–4 show a band only on the focused series. */
function bandSeries(
  series: readonly TrajectorySeries[],
  bands: "auto" | "none",
): readonly TrajectorySeries[] {
  if (bands === "none") return [];
  return series.length <= 2 ? series : series.filter((line) => line.role === "focus");
}

type LabelProps = Readonly<{
  x?: number | string;
  y?: number | string;
  index?: number;
  value?: unknown;
}>;
type LabelInput = Readonly<{
  line: TrajectorySeries;
  rows: readonly ChartRow[];
  unit: ValueUnit;
  compact: boolean;
}>;

/** Direct label at the line's last point, in ink (text never wears the series colour, UI §7.3). */
function endLabel({ line, rows, unit, compact }: LabelInput) {
  const lastIndex = rows.findLastIndex((row) => typeof row[line.id] === "number");
  function EndLabel({ x, y, index, value }: LabelProps) {
    if (index !== lastIndex || typeof value !== "number") return <g />;
    return (
      <text
        x={Number(x) + END_LABEL_GAP}
        y={Number(y) + END_LABEL_FONT_PX / 3}
        fill="var(--foreground)"
        fontSize={END_LABEL_FONT_PX}
      >
        {endLabelText(line.label, value, unit, compact)}
      </text>
    );
  }
  return EndLabel;
}

type LinesInput = Readonly<{
  series: readonly TrajectorySeries[];
  rows: readonly ChartRow[];
  unit: ValueUnit;
  animate: boolean;
  compact: boolean;
}>;

function renderLines({ series, rows, unit, animate, compact }: LinesInput) {
  return series.map((line) => {
    const stroke = line.role === "context" ? VIZ.other : line.color;
    const Label =
      series.length <= MAX_LABELLED_SERIES ? endLabel({ line, rows, unit, compact }) : undefined;
    return (
      <Line
        key={line.id}
        dataKey={line.id}
        name={line.label}
        stroke={stroke}
        strokeWidth={2}
        connectNulls
        isAnimationActive={animate}
        animationDuration={EXTEND_MS}
        dot={{ r: 4, fill: stroke, stroke: VIZ.surface, strokeWidth: 2 }}
        activeDot={{ r: 5, stroke: VIZ.surface, strokeWidth: 2 }}
        label={Label ? (props: LabelProps) => <Label {...props} /> : undefined}
      />
    );
  });
}

function renderReplicaLines(series: readonly TrajectorySeries[]) {
  return series.flatMap((line) =>
    (line.replicas ?? []).map((_, k) => (
      <Line
        key={`${line.id}-r${k}`}
        dataKey={`${line.id}__r${k}`}
        stroke={VIZ.other}
        strokeWidth={1}
        dot={false}
        connectNulls
        isAnimationActive={false}
        tooltipType="none"
      />
    )),
  );
}

function renderBands(series: readonly TrajectorySeries[], bands: "auto" | "none") {
  return bandSeries(series, bands).map((line) => (
    <Area
      key={`${line.id}-band`}
      dataKey={`${line.id}__band`}
      stroke="none"
      fill={line.color}
      fillOpacity={0.1}
      connectNulls
      isAnimationActive={false}
      tooltipType="none"
    />
  ));
}

type TrajectoryTooltipProps = Readonly<{
  active?: boolean;
  payload?: TooltipContentProps["payload"];
  label?: TooltipContentProps["label"];
  series: readonly TrajectorySeries[];
  unit: ValueUnit;
  formatX: (x: number) => string;
}>;

/** One tooltip for all series at the crosshair: value (+ band) first, series second (UI §7.3). */
function TrajectoryTooltip({
  active,
  payload,
  label,
  series,
  unit,
  formatX,
}: TrajectoryTooltipProps) {
  const row: ChartRow | undefined = payload?.[0]?.payload;
  if (!active || !row) return null;
  const rows = series.map((line) => {
    const band = row[`${line.id}__band`];
    const median = row[line.id];
    const value = typeof median === "number" ? formatValue(unit, median) : "—";
    const withBand = Array.isArray(band)
      ? `${value} (${formatBandRange(unit, band[0], band[1])})`
      : value;
    return { key: line.id, label: line.label, color: line.color, value: withBand };
  });
  return <ChartTooltipCard heading={formatX(Number(label))} rows={rows} />;
}

type OverlaysInput = Readonly<{
  series: readonly TrajectorySeries[];
  annotations: readonly TrajectoryAnnotation[];
  playheadX?: number;
  zeroBaseline: boolean;
}>;

/** Flag and baseline labels get a 3 px halo in the figure surface so crossing lines never run through text. */
const LABEL_HALO = {
  fontSize: 12,
  stroke: VIZ.surface,
  strokeWidth: 3,
  strokeLinejoin: "round",
  paintOrder: "stroke",
} as const;

/**
 * The live playhead, the Neutral baseline (labelled on the side the line leaves free) and event flags. The playhead
 * comes first so flag labels paint over it.
 */
function renderOverlays({ series, annotations, playheadX, zeroBaseline }: OverlaysInput) {
  const neutralPosition = zeroLabelSide(series) === "below" ? "insideTopLeft" : "insideBottomLeft";
  return [
    playheadX === undefined ? null : (
      <ReferenceLine key="playhead" x={playheadX} stroke={VIZ.glow} strokeWidth={1.5} />
    ),
    zeroBaseline ? (
      <ReferenceLine
        key="zero"
        y={0}
        stroke={VIZ.axis}
        label={{
          ...LABEL_HALO,
          value: "Neutral",
          position: neutralPosition,
          fill: "var(--muted-foreground)",
        }}
      />
    ) : null,
    ...annotations.map((note) => (
      <ReferenceLine
        key={`${note.x}-${note.label}`}
        x={note.x}
        stroke={VIZ.axis}
        label={{
          ...LABEL_HALO,
          value: note.label,
          position: "insideTopLeft",
          fill: "var(--foreground)",
        }}
      />
    )),
  ];
}

type AxesInput = Readonly<{
  unit: ValueUnit;
  values: readonly number[];
  xDomain: readonly [number, number];
  xTicks: readonly Tick[];
}>;

/** Every median and band edge, for units whose domain follows the data (usd, count, index). */
function seriesValues(series: readonly TrajectorySeries[]): number[] {
  return series.flatMap((line) =>
    line.points.flatMap((point) => [
      ...(point.median === null ? [] : [point.median]),
      ...(point.band ?? []),
    ]),
  );
}

/**
 * Fixed domains on both axes (UI §7.3: nothing rescales while a run is live): simulated time with day-start ticks,
 * clean value ticks without a y rule. Before any data exists Recharts drops a y domain it cannot merge with data, so
 * allowDataOverflow forces it then; with data it stays off, because it clips lines and edge dots to the plot.
 */
function renderAxes({ unit, values, xDomain, xTicks }: AxesInput) {
  const domain = valueDomain(unit, values);
  return [
    <CartesianGrid key="grid" vertical={false} stroke={VIZ.grid} />,
    <XAxis
      key="x"
      dataKey="x"
      type="number"
      domain={[xDomain[0], xDomain[1]]}
      ticks={xTicks.map((tick) => tick.value)}
      interval={0}
      tickFormatter={(value: number) => xTicks.find((tick) => tick.value === value)?.label ?? ""}
      stroke={VIZ.axis}
      tick={AXIS_TICK}
      tickLine={false}
    />,
    <YAxis
      key="y"
      type="number"
      domain={[domain[0], domain[1]]}
      allowDataOverflow={values.length === 0}
      ticks={valueTicks(unit, domain)}
      tickFormatter={(value: number) => tickLabel(unit, value)}
      width={Y_AXIS_WIDTH}
      axisLine={false}
      tickLine={false}
      tick={AXIS_TICK}
    />,
  ];
}

/** Lines on simulated time: fixed x domain, a dot at every round end, median line + 10% wash band, event flags, playhead. */
export function TrajectoryChart(props: TrajectoryChartProps) {
  const { series, unit, formatX, height = 280, bands = "auto" } = props;
  const animate = !usePrefersReducedMotion();
  const [sizeRef, width] = useElementWidth<HTMLDivElement>();
  const compact = width > 0 && width < COMPACT_BELOW_PX;
  const merged = mergeSeriesRows(series);
  // With no data Recharts draws no axes; two empty rows at the domain ends keep the real axes (UI §7.3 empty state).
  const rows = merged.length > 0 ? merged : [{ x: props.xDomain[0] }, { x: props.xDomain[1] }];
  const labelled = series.length <= MAX_LABELLED_SERIES;
  const right = labelled ? endLabelMargin(series, unit, compact) : UNLABELLED_RIGHT_MARGIN;
  const plotWidth = Math.max(0, width - Y_AXIS_WIDTH - right);
  const xTicks = thinTicksToFit(props.xTicks, props.xDomain, plotWidth, MIN_TICK_GAP_PX);
  return (
    <div ref={sizeRef} className="h-full w-full">
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart
          data={rows}
          margin={{ top: 16, right, bottom: 4, left: 0 }}
          accessibilityLayer
        >
          {renderAxes({
            unit,
            values: seriesValues(series),
            xDomain: props.xDomain,
            xTicks,
          })}
          {renderOverlays({
            series,
            annotations: props.annotations ?? [],
            playheadX: props.playheadX,
            zeroBaseline: props.zeroBaseline ?? false,
          })}
          {renderBands(series, bands)}
          {props.showReplicas ? renderReplicaLines(series) : null}
          {renderLines({ series, rows, unit, animate, compact })}
          <Tooltip
            cursor={{ stroke: VIZ.axis, strokeWidth: 1 }}
            content={(tooltip) => (
              <TrajectoryTooltip
                active={tooltip.active}
                payload={tooltip.payload}
                label={tooltip.label}
                series={series}
                unit={unit}
                formatX={formatX}
              />
            )}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
