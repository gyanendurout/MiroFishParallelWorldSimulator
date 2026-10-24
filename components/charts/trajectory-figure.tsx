"use client";

import { useState } from "react";

import type { Tick, ValueUnit } from "./axis";
import { ChartFigure, type ChartState, type FigureSize } from "./chart-figure";
import { describeTrajectory } from "./describe";
import { TrajectoryChart, type TrajectoryAnnotation } from "./trajectory-chart";
import { trajectoryTable, type TrajectorySeries } from "./trajectory-model";

const DEFAULT_HEIGHT = 280;

export type TrajectoryFigureProps = Readonly<{
  id: string;
  figureLabel?: string;
  title: string;
  subtitle?: string;
  caption?: string;
  source: string;
  metric: string;
  unit: ValueUnit;
  series: readonly TrajectorySeries[];
  xDomain: readonly [number, number];
  xTicks: readonly Tick[];
  labelX: (x: number) => string;
  formatX: (x: number) => string;
  annotations?: readonly TrajectoryAnnotation[];
  playheadX?: number;
  height?: number;
  zeroBaseline?: boolean;
  showReplicas?: boolean;
  /** Fixed value domain for live views (no rescaling mid-run). */
  domain?: readonly [number, number];
  size?: FigureSize;
  state?: ChartState;
  onRetry?: () => void;
}>;

/** ChartFigure + TrajectoryChart with legend isolation, table twin and summary sentence. */
export function TrajectoryFigure(props: TrajectoryFigureProps) {
  const [isolated, setIsolated] = useState<string | null>(null);
  const visible = isolated ? props.series.filter((line) => line.id === isolated) : props.series;
  const legend = props.series.map((line) => ({
    id: line.id,
    label: line.label,
    color: line.color,
    mark: "line" as const,
    dimmed: isolated !== null && isolated !== line.id,
  }));
  const described = visible.map((line) => ({
    label: line.label,
    points: line.points.map((point) => ({ x: point.x, y: point.median })),
  }));
  const { metric, unit, labelX, formatX } = props;
  return (
    <ChartFigure
      id={props.id}
      figureLabel={props.figureLabel}
      title={props.title}
      subtitle={props.subtitle}
      caption={props.caption}
      source={props.source}
      legend={legend}
      onToggleSeries={(id) => setIsolated((current) => (current === id ? null : id))}
      summary={describeTrajectory({ metric, unit, series: described, labelX })}
      table={trajectoryTable({ caption: props.title, unit, labelX: formatX, series: props.series })}
      csvFilename={`${props.id}.csv`}
      height={props.height ?? DEFAULT_HEIGHT}
      size={props.size}
      state={props.state}
      onRetry={props.onRetry}
    >
      <TrajectoryChart
        series={visible}
        unit={unit}
        xDomain={props.xDomain}
        xTicks={props.xTicks}
        formatX={formatX}
        annotations={props.annotations}
        playheadX={props.playheadX}
        height={props.height}
        zeroBaseline={props.zeroBaseline}
        domain={props.domain}
        showReplicas={props.showReplicas}
      />
    </ChartFigure>
  );
}
