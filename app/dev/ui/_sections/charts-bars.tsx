"use client";

import { useState } from "react";

import { toShareOfVoiceBars } from "@/components/charts/bars-model";
import { ChartFigure } from "@/components/charts/chart-figure";
import { DistributionFigure } from "@/components/charts/distribution-figure";
import { rankedBarsHeight } from "@/components/charts/ranked-bar-chart";
import { SegmentBar } from "@/components/charts/segment-bar";
import { ShareOfVoiceChart } from "@/components/charts/share-of-voice-chart";
import { formatPercent } from "@/lib/utils/format";

import {
  SEGMENT_SLICES,
  SENTIMENT_BY_DAY,
  SENTIMENT_BY_SEGMENT,
  SOV_LABELS,
  SOV_SHARES,
} from "../_samples";
import { Specimen } from "./specimen";

const SOURCE = "Run B · Day 7 · n = 3 replicas × 80 agents";

function Distributions() {
  return (
    <>
      <Specimen
        name="Distribution · by segment"
        note="Diverging bars centred on zero; the neutral bin straddles it."
        className="block"
      >
        <DistributionFigure
          id="fig-dist-segments"
          figureLabel="Fig. 5"
          title="Value seekers were the least positive"
          subtitle="Sentiment on Day 7 by segment · share of agents per bin"
          source={SOURCE}
          rows={SENTIMENT_BY_SEGMENT}
        />
      </Specimen>
      <Specimen
        name="Distribution · per day"
        note="Vertical form: one column per day."
        className="block"
      >
        <DistributionFigure
          id="fig-dist-days"
          figureLabel="Fig. 6"
          title="Opinion split after the price reveal"
          subtitle="Sentiment per day · share of all 80 agents per bin"
          source="Run B · Days 1–6"
          rows={SENTIMENT_BY_DAY}
          orientation="columns"
        />
      </Specimen>
    </>
  );
}

function ShareOfVoice() {
  const bars = toShareOfVoiceBars(SOV_SHARES, SOV_LABELS, "subject");
  const table = {
    caption: "Share of voice, Day 7",
    columns: [
      { key: "brand", label: "Brand" },
      { key: "share", label: "Share", numeric: true, sortKey: "share__sort" },
    ],
    rows: bars.map((bar) => ({
      brand: bar.label,
      share: formatPercent(bar.value),
      share__sort: bar.value,
    })),
  };
  return (
    <Specimen
      name="Share of voice"
      note="Subject in signal, competitors grey, Unbranded faint with a hairline."
      className="block"
    >
      <ChartFigure
        id="fig-sov"
        figureLabel="Fig. 7"
        title="Paddle X led the brand conversation"
        subtitle="Share of brand mentions, Day 7"
        source="Share of 214 posts mentioning any brand, Day 7"
        summary="Paddle X held 38% of brand mentions on Day 7; Rival Co followed at 24%."
        table={table}
        csvFilename="share-of-voice.csv"
        height={rankedBarsHeight(bars.length)}
      >
        <ShareOfVoiceChart shares={SOV_SHARES} labels={SOV_LABELS} subjectKey="subject" />
      </ChartFigure>
    </Specimen>
  );
}

function SegmentBars() {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set(["club"]));
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <Specimen
      name="Segment bar"
      note="Slot order, 2 px surface gaps, names in the legend row; compact form below; click to filter."
      className="flex-col items-stretch gap-6"
    >
      <SegmentBar
        segments={SEGMENT_SLICES}
        label="Segments of the world"
        selected={selected}
        onToggle={toggle}
      />
      <SegmentBar segments={SEGMENT_SLICES} compact label="Segments (compact)" />
    </Specimen>
  );
}

/** Bars, distributions and shares for the /dev/ui charts section. */
export function BarChartsSpecimens() {
  return (
    <>
      <SegmentBars />
      <Distributions />
      <ShareOfVoice />
    </>
  );
}
