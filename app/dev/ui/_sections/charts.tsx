"use client";

import { dayTicks } from "@/components/charts/axis";
import { MetricTile } from "@/components/charts/metric-tile";
import { VIZ } from "@/components/charts/palette";
import { TrajectoryFigure } from "@/components/charts/trajectory-figure";
import { ObservatoryWindow } from "@/components/shared/observatory-window";
import { formatSimLabel } from "@/lib/utils/format";

import {
  AWARENESS_SPARK,
  dayOf,
  EMPTY_SERIES,
  EVENTS,
  ROUND_ENDS,
  SCHEDULE_END,
  SCHEDULE_START,
  SEGMENT_SERIES,
  SENTIMENT_SERIES,
  SINGLE_SERIES,
  VARIANT_SERIES,
} from "../_samples";
import { BarChartsSpecimens } from "./charts-bars";
import { LiftChartsSpecimens } from "./charts-lift";
import { PriceChartsSpecimens } from "./charts-price";
import { Specimen } from "./specimen";

const STATE_HEIGHT = 200;
const SOURCE = "Run B · launch-week · n = 3 replicas × 80 agents";

/**
 * Shared x axis: simulated time over the whole schedule, a tick at every day start (UI §11.2). Each chart thins
 * the ticks to fit its own plot width.
 */
function useScheduleAxis() {
  return {
    xDomain: [SCHEDULE_START, SCHEDULE_END] as const,
    xTicks: dayTicks(SCHEDULE_START, SCHEDULE_END),
    labelX: (x: number) => `Day ${dayOf(x)}`,
    formatX: formatSimLabel,
  };
}

function PaperTrajectories() {
  const axis = useScheduleAxis();
  return (
    <>
      <Specimen
        name="Trajectory · one series"
        note="Ink line on paper, 10% band, a dot at every round end."
        className="block"
      >
        <TrajectoryFigure
          {...axis}
          id="fig-awareness"
          figureLabel="Fig. 1"
          title="Awareness reached 45% by Day 9"
          subtitle="Share of agents aware of the paddle · median of 3 replicas, 10–90% band"
          source={SOURCE}
          metric="Awareness"
          unit="share"
          series={SINGLE_SERIES(VIZ.ink)}
          annotations={EVENTS}
          caption="Most of the rise came in the two days after the price reveal."
        />
      </Specimen>
      <Specimen
        name="Trajectory · segments"
        note="Up to 4 lines with end labels; bands appear on an isolated series."
        className="block"
      >
        <TrajectoryFigure
          {...axis}
          id="fig-segments"
          figureLabel="Fig. 2"
          title="Club players led awareness at 58%"
          subtitle="Awareness by segment · click a legend entry to isolate it"
          source={SOURCE}
          metric="Awareness"
          unit="share"
          series={SEGMENT_SERIES}
          annotations={EVENTS}
        />
      </Specimen>
      <Specimen
        name="Trajectory · variants"
        note="Emphasis: the focused variant in signal, the others in the context grey."
        className="block"
      >
        <TrajectoryFigure
          {...axis}
          id="fig-variants"
          figureLabel="Fig. 3"
          title="B · $219 trailed A on intent from Day 3"
          subtitle="Purchase intent by variant · band on the focused variant"
          source="Runs A–C · paired replicas"
          metric="Intent"
          unit="share"
          series={VARIANT_SERIES}
        />
      </Specimen>
      <Specimen
        name="Trajectory · sentiment"
        note="Scores sit on a labelled Neutral baseline; no polarity washes."
        className="block"
      >
        <TrajectoryFigure
          {...axis}
          id="fig-sentiment"
          figureLabel="Fig. 4"
          title="Sentiment stayed mildly positive"
          subtitle="Mean sentiment, −1 to +1 · median of 3 replicas"
          source={SOURCE}
          metric="Mean sentiment"
          unit="score"
          series={SENTIMENT_SERIES}
          zeroBaseline
        />
      </Specimen>
    </>
  );
}

function ObservatoryTrajectory() {
  const axis = useScheduleAxis();
  return (
    <Specimen
      name="Trajectory · observatory"
      note="Single series in world-glow; the playhead marks the live round."
      className="block"
    >
      <ObservatoryWindow label="Live run specimen" className="p-3 md:p-4">
        <TrajectoryFigure
          {...axis}
          id="fig-live"
          figureLabel="Live"
          title="Awareness is still climbing"
          subtitle="Round 8 of 16 · median of 3 replicas"
          source="Run B · live"
          metric="Awareness"
          unit="share"
          series={SINGLE_SERIES(VIZ.glow)}
          playheadX={ROUND_ENDS[7]}
          annotations={EVENTS}
        />
      </ObservatoryWindow>
    </Specimen>
  );
}

function ChartStates() {
  const axis = useScheduleAxis();
  const common = {
    ...axis,
    source: SOURCE,
    metric: "Intent",
    unit: "share" as const,
    height: STATE_HEIGHT,
  };
  return (
    <Specimen
      name="Chart states"
      note="Skeleton on first load, real axes when empty, the error stays inside the figure."
      className="grid items-start gap-4 lg:grid-cols-3"
    >
      <TrajectoryFigure
        {...common}
        id="fig-loading"
        title="Loading"
        series={EMPTY_SERIES}
        state="loading"
      />
      <TrajectoryFigure
        {...common}
        id="fig-empty"
        title="Intent appears after Day 1"
        series={EMPTY_SERIES}
        state="empty"
      />
      <TrajectoryFigure
        {...common}
        id="fig-error"
        title="Intent by day"
        series={EMPTY_SERIES}
        state="error"
        onRetry={() => undefined}
      />
    </Specimen>
  );
}

function MetricTiles() {
  return (
    <Specimen
      name="Metric tiles"
      note="Median and band, signed delta, sparkline, base; dash before Day 1."
      className="grid grid-cols-2 items-stretch gap-4 xl:grid-cols-4"
    >
      <MetricTile
        label="Awareness"
        value="41%"
        band="36–47%"
        delta={{ text: "▲ 6 pts", tone: "positive" }}
        spark={AWARENESS_SPARK}
        base="n = 3 · 80 agents"
        href="#fig-awareness"
      />
      <MetricTile
        label="Mean sentiment"
        value="+0.18"
        band="+0.09–0.24"
        delta={{ text: "▼ 0.04", tone: "negative" }}
        spark={[0.1, 0.14, 0.2, 0.22, 0.18]}
        base="n = 3 · 80 agents"
      />
      <MetricTile label="Intent" value={null} base="n = 3 · 80 agents" />
      <MetricTile label="Reach" value={null} base="n = 3 · 80 agents" error />
    </Specimen>
  );
}

export function ChartsSection() {
  return (
    <>
      <MetricTiles />
      <PaperTrajectories />
      <ObservatoryTrajectory />
      <ChartStates />
      <BarChartsSpecimens />
      <PriceChartsSpecimens />
      <LiftChartsSpecimens />
    </>
  );
}
