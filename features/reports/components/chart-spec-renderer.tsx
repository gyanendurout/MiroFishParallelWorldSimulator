"use client";

import type { Tick } from "@/components/charts/axis";
import { ChartFigure } from "@/components/charts/chart-figure";
import { DistributionFigure } from "@/components/charts/distribution-figure";
import { segmentColor, singleSeriesColor, VIZ } from "@/components/charts/palette";
import { TrajectoryFigure } from "@/components/charts/trajectory-figure";
import type { TrajectorySeries } from "@/components/charts/trajectory-model";
import { toBandPoint } from "@/components/charts/transforms";
import { shortId } from "@/lib/utils/format";

import { resolveChart, type ChartSources, type ResolvedChart } from "../chart-data";
import { DemandFigure, LevelsFigure, LiftsFigure, PsmFigure, SovFigure, type FigureFrame } from "./spec-figures";

export type ChartSpecView = Readonly<{
  id: string;
  type: string;
  title: string;
  caption: string;
  base: string;
  series: readonly Readonly<{ key: string; label: string; band: boolean }>[];
  x: Readonly<{ kind: string; label: string }>;
  y: Readonly<{ label: string; unit: "share" | "score" | "usd" | "count" | "index" }>;
}>;

type RendererProps = Readonly<{
  spec: ChartSpecView;
  sources: ChartSources;
  reportId: string;
  figureNumber: number;
  /** Variant letter drawn in signal (emphasis form, UI §5.6); null = no emphasis. */
  focus: string | null;
  /** Colour slots for segment ids, in the order the report names them. */
  segmentSlots: ReadonlyMap<string, number>;
}>;

const ROUND_LABEL = (round: number): string => `R${String(round).padStart(2, "0")}`;

function lineColor(line: Extract<ResolvedChart, { kind: "trajectory" }>["lines"][number], total: number, slots: ReadonlyMap<string, number>, focus: string | null): string {
  if (total === 1) return singleSeriesColor("paper");
  if (line.segmentId) return segmentColor(slots.get(line.segmentId) ?? 1);
  return focus === null || line.letter === focus ? VIZ.signal : VIZ.other;
}

function Trajectory({ frame, chart, spec, slots, focus }: { readonly frame: FigureFrame; readonly chart: Extract<ResolvedChart, { kind: "trajectory" }>; readonly spec: ChartSpecView; readonly slots: ReadonlyMap<string, number>; readonly focus: string | null }) {
  const xs = chart.lines.flatMap((line) => line.points.map((point) => (chart.xKind === "round" ? point.round : point.simDay)));
  const min = Math.min(...xs);
  const max = Math.max(...xs);
  const label = (x: number): string => (chart.xKind === "round" ? ROUND_LABEL(x) : `Day ${x}`);
  const ticks: Tick[] = [...new Set(xs)].toSorted((a, b) => a - b).map((value) => ({ value, label: label(value) }));
  const series: TrajectorySeries[] = chart.lines.map((line) => ({
    id: line.id,
    label: line.label,
    color: lineColor(line, chart.lines.length, slots, focus),
    role: chart.lines.length > 1 && focus !== null && !line.segmentId ? (line.letter === focus ? "focus" : "context") : undefined,
    points: line.points
      .filter((point) => point.median !== null)
      .map((point) => toBandPoint(chart.xKind === "round" ? point.round : point.simDay, line.band ? point : { ...point, p10: null, p90: null })),
  }));
  return (
    <TrajectoryFigure
      {...frame}
      metric={spec.y.label || spec.title}
      unit={chart.unit}
      series={series}
      xDomain={[min, max === min ? min + 1 : max]}
      xTicks={ticks.length > 8 ? ticks.filter((_, i) => i % Math.ceil(ticks.length / 8) === 0) : ticks}
      labelX={label}
      formatX={label}
      size="wide"
    />
  );
}

/** ENGINE §17.9 `ChartSpec` → figure (PD-04). Every figure carries its id, number, finding title, base line and table twin. */
export function ChartSpecRenderer({ spec, sources, reportId, figureNumber, focus, segmentSlots }: RendererProps) {
  const frame: FigureFrame = {
    id: `fig-${spec.id}`,
    figureLabel: `Fig. ${figureNumber}`,
    title: spec.title,
    caption: spec.caption,
    source: spec.base,
    csvFilename: `report-${shortId(reportId)}-${spec.id}.csv`,
  };
  const chart = resolveChart(spec, sources);
  switch (chart.kind) {
    case "trajectory":
      return <Trajectory frame={frame} chart={chart} spec={spec} slots={segmentSlots} focus={focus} />;
    case "levels":
      return <LevelsFigure frame={frame} rows={chart.rows} unit={chart.unit} />;
    case "lift":
      return <LiftsFigure frame={frame} rows={chart.rows} focus={focus} />;
    case "distribution":
      return <DistributionFigure id={frame.id} figureLabel={frame.figureLabel} title={frame.title} caption={frame.caption} source={frame.source} rows={chart.rows} orientation="columns" />;
    case "sov":
      return <SovFigure frame={frame} sov={chart.sov} />;
    case "psm":
      return <PsmFigure frame={frame} psm={chart.psm} />;
    case "demand":
      return <DemandFigure frame={frame} gg={chart.gg} />;
    case "unavailable":
      return (
        <ChartFigure {...frame} state="empty" emptyCaption={`Chart unavailable: ${chart.reason}${spec.caption ? ` ${spec.caption}` : ""}`} summary={`Chart unavailable. ${chart.reason}`} table={{ caption: frame.title, columns: [], rows: [] }} height={96}>
          <div />
        </ChartFigure>
      );
  }
}
