"use client";

import { toShareOfVoiceBars } from "./bars-model";
import { RankedBarChart } from "./ranked-bar-chart";

type ShareOfVoiceChartProps = Readonly<{
  shares: Readonly<Record<string, number>>;
  labels: Readonly<Record<string, string>>;
  subjectKey: string;
  height?: number;
}>;

/** UI §5.5: brand-mention share for one day; subject in signal, competitors grey, "Unbranded" faint with a hairline. */
export function ShareOfVoiceChart({ shares, labels, subjectKey, height }: ShareOfVoiceChartProps) {
  return (
    <RankedBarChart
      bars={toShareOfVoiceBars(shares, labels, subjectKey)}
      unit="share"
      height={height}
    />
  );
}
