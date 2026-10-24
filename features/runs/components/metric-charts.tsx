"use client";

import { useState } from "react";

import { dayTicks } from "@/components/charts/axis";
import { toShareOfVoiceBars, type DistributionRow } from "@/components/charts/bars-model";
import { ChartFigure } from "@/components/charts/chart-figure";
import { DistributionFigure } from "@/components/charts/distribution-figure";
import { rankedBarsHeight } from "@/components/charts/ranked-bar-chart";
import { ShareOfVoiceChart } from "@/components/charts/share-of-voice-chart";
import { TrajectoryFigure } from "@/components/charts/trajectory-figure";
import type { TrajectorySeries } from "@/components/charts/trajectory-model";
import { useMediaQuery } from "@/components/shared/use-media-query";
import { singleSeriesColor } from "@/components/charts/palette";
import { Switch } from "@/components/ui/switch";
import { formatPercent } from "@/lib/utils/format";

import type { ReplicaRounds, RunEventDto, SentimentHistRow } from "../contract-stub";
import { awarenessTitle, labelForX, xDomainOf } from "../timeline-axes";
import {
  segmentTrajectories,
  trajectoryFromAggregate,
  xForRound,
  type AggregateLike,
  type RoundSlot,
  type SegmentRef,
} from "../view-models";

const MOBILE_QUERY = "(max-width: 767px)";
const MOBILE_TICKS = 6;
const DESKTOP_TICKS = 8;
const MAX_SEGMENT_LINES = 4;
const SMALL_MULTIPLE_HEIGHT = 120;

export type MetricChartsProps = Readonly<{
  aggregate: AggregateLike | null;
  timeline: readonly RoundSlot[];
  segments: readonly SegmentRef[];
  events: readonly RunEventDto[];
  frontier: number;
  live: boolean;
  replicasUsed: number;
  agents: number;
  runLabel: string;
  letter: string;
  replicaRounds: readonly ReplicaRounds[];
  sentimentHist: readonly SentimentHistRow[];
  sharesOfVoice: Readonly<Record<string, number>>;
  subjectName: string;
}>;

const emptyIf = (hasData: boolean): "ready" | "empty" => (hasData ? "ready" : "empty");

/** Metric figures of the run page: fixed x domain from the start, fixed value domain while live (no rescaling). */
export function MetricCharts(props: MetricChartsProps) {
  const { aggregate, timeline, segments, frontier, live } = props;
  const [showReplicas, setShowReplicas] = useState(false);
  const mobile = useMediaQuery(MOBILE_QUERY);
  const [start, end] = xDomainOf(timeline);
  const common = {
    xDomain: [start, end] as const,
    xTicks: dayTicks(start, end, mobile ? MOBILE_TICKS : DESKTOP_TICKS),
    labelX: (x: number) => labelForX(x, timeline),
    formatX: (x: number) => labelForX(x, timeline),
    annotations: props.events.map((event) => ({ x: event.simMinute, label: event.title })),
    playheadX: live && frontier > 0 ? xForRound(frontier, timeline) : undefined,
  };
  const source = `Run ${props.letter} · n = ${props.replicasUsed} · ${props.agents} agents · rounds 1–${frontier}`;
  const subtitle = `Median and 10–90% band across ${props.replicasUsed} ${props.replicasUsed === 1 ? "replica" : "replicas"}`;
  const hasData = frontier > 0;
  const state = emptyIf(hasData);
  const emptyCaption = "Waiting for Day 1";
  const replicaLines = (key: string): TrajectorySeries["replicas"] =>
    showReplicas
      ? props.replicaRounds.map((replica) => replica.rounds.map((row) => ({ x: xForRound(row.round, timeline), y: row.values[key] ?? null })))
      : undefined;
  const overall = (key: string, label: string): TrajectorySeries => ({
    ...trajectoryFromAggregate(aggregate, key, timeline, { id: key, label, color: singleSeriesColor("observatory") }),
    replicas: replicaLines(key),
  });
  const lines = segmentTrajectories(aggregate, "awarenessRate", timeline, segments);
  const manySegments = lines.length > MAX_SEGMENT_LINES;
  const histRows: DistributionRow[] = props.sentimentHist.map((row) => ({ id: `r${row.round}`, label: `R${String(row.round).padStart(2, "0")}`, hist: row.hist, n: props.agents }));
  const shareLabels = Object.fromEntries(Object.keys(props.sharesOfVoice).map((key) => [key, key]));
  const bars = toShareOfVoiceBars(props.sharesOfVoice, shareLabels, props.subjectName);
  const sovTable = {
    caption: "Share of voice, latest round",
    columns: [
      { key: "brand", label: "Brand" },
      { key: "share", label: "Share", numeric: true, sortKey: "share__sort" },
    ],
    rows: bars.map((bar) => ({ brand: bar.label, share: formatPercent(bar.value), share__sort: bar.value })),
  };
  return (
    <div className="flex flex-col gap-stack">
      <label className="flex items-center gap-2 self-end text-sm">
        <Switch size="sm" checked={showReplicas} onCheckedChange={setShowReplicas} aria-label="Show replicas" />
        Show replicas
      </label>
      {manySegments ? (
        <div id="fig-awareness" className="grid gap-3 md:grid-cols-2">
          {lines.map((line) => (
            <TrajectoryFigure key={line.id} {...common} id={`fig-awareness-${line.id}`} title={line.label} source={source} metric="Awareness" unit="share" series={[line]} height={SMALL_MULTIPLE_HEIGHT} domain={[0, 1]} state={state} />
          ))}
        </div>
      ) : (
        <TrajectoryFigure {...common} id="fig-awareness" figureLabel="Fig. 1" title={awarenessTitle(aggregate, segments)} subtitle={`${subtitle} · share of agents`} source={source} metric="Awareness" unit="share" series={lines} domain={live ? [0, 1] : undefined} state={state} />
      )}
      <TrajectoryFigure {...common} id="fig-sentiment" figureLabel="Fig. 2" title="Overall sentiment" subtitle={`${subtitle} · mean stance, −1 to +1`} source={source} metric="Sentiment" unit="score" series={[overall("sentimentMean", "Sentiment")]} zeroBaseline showReplicas={showReplicas} domain={[-1, 1]} state={state} />
      <TrajectoryFigure {...common} id="fig-intent" figureLabel="Fig. 3" title="Overall purchase intent" subtitle={`${subtitle} · share of agents`} source={source} metric="Intent" unit="share" series={[overall("intentMean", "Intent")]} showReplicas={showReplicas} domain={live ? [0, 1] : undefined} state={state} />
      <DistributionFigure id="fig-bins" figureLabel="Fig. 4" title="Opinion spread by round" subtitle="Sentiment bins · share of all agents, selected replica" source={source} rows={histRows} orientation="columns" state={emptyIf(histRows.length > 0)} caption={histRows.length ? undefined : emptyCaption} />
      <ChartFigure id="fig-sov" figureLabel="Fig. 5" title={`${props.subjectName} share of voice`} subtitle="Share of brand mentions, latest round, selected replica" source={source} summary={`${props.subjectName} held ${formatPercent(props.sharesOfVoice[props.subjectName] ?? 0)} of brand mentions.`} table={sovTable} csvFilename="share-of-voice.csv" height={rankedBarsHeight(bars.length)} state={state} emptyCaption={emptyCaption}>
        <ShareOfVoiceChart shares={props.sharesOfVoice} labels={shareLabels} subjectKey={props.subjectName} />
      </ChartFigure>
    </div>
  );
}
