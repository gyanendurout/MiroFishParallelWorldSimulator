"use client";

import { LiftChart } from "@/components/charts/lift-chart";
import { liftDomain, liftText, isHollow, type LiftLike } from "@/components/charts/lift-model";
import { RangeBar } from "@/components/charts/range-bar";
import { DotMeter } from "@/components/shared/dot-meter";

import { Specimen } from "./specimen";

const LIFTS: readonly LiftLike[] = [
  { metric: "intentMean", variant: "B", kind: "ratio", median: -0.13, p10: -0.22, p90: -0.04, classification: "clear_loss" },
  { metric: "intentMean", variant: "C", kind: "ratio", median: 0.02, p10: -0.05, p90: 0.08, classification: "no_clear_difference" },
  { metric: "intentMean", variant: "D", kind: "ratio", median: 0.21, p10: 0.12, p90: 0.3, classification: "clear_gain" },
];

/** Report primitives for the /dev/ui charts section: lift forest plot (both modes), range bar, dot meter. */
export function LiftChartsSpecimens() {
  const rows = LIFTS.map((lift) => ({
    id: lift.variant,
    label: `Variant ${lift.variant}`,
    detail: liftText(lift),
    median: lift.median,
    p10: lift.p10,
    p90: lift.p90,
    focus: lift.variant === "B",
    hollow: isHollow(lift),
  }));
  return (
    <>
      <Specimen name="Lift chart · lift" note="Zero line, hollow dot when the band includes 0, focus variant in signal." className="block">
        <LiftChart rows={rows} mode="lift" unit="share" domain={liftDomain(LIFTS)} />
      </Specimen>
      <Specimen name="Lift chart · level" note="Median dot and band per row, no zero line." className="block">
        <LiftChart rows={rows.map((row) => ({ ...row, median: 0.4 + (row.median ?? 0), p10: 0.35 + (row.p10 ?? 0) / 2, p90: 0.45 + (row.p90 ?? 0) / 2, hollow: false }))} mode="level" unit="share" domain={[0, 1]} />
      </Specimen>
      <Specimen name="Range bar" note="120 px track, band wash, median tick.">
        <RangeBar median={0.27} low={0.23} high={0.31} />
        <RangeBar median={0.56} low={0.52} high={0.595} />
        <RangeBar median={0.3} low={null} high={null} />
      </Specimen>
      <Specimen name="Dot meter" note="Ordinal levels as dots beside a word.">
        <DotMeter filled={4} of={4} label="severe" tone="destructive" />
        <DotMeter filled={2} of={3} label="near" tone="warning" />
        <DotMeter filled={1} of={3} label="easy" />
      </Specimen>
    </>
  );
}
