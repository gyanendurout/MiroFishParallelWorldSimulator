export type LiftClass = "clear_gain" | "clear_loss" | "no_clear_difference";
export type LiftLike = Readonly<{
  metric: string;
  variant: string;
  kind: "ratio" | "delta";
  median: number;
  p10: number | null;
  p90: number | null;
  classification: LiftClass;
}>;

const MINUS = "−";
const PERCENT = 100;
const MIN_EXTENT = 0.05;
const SMALL_EXTENT = 0.1;
const MID_EXTENT = 0.5;
const SMALL_STEP = 0.05;
const MID_STEP = 0.1;
const LARGE_STEP = 0.25;

const signed = (text: string, value: number): string =>
  text === "0" || text === "0.00" ? text : `${value > 0 ? "+" : MINUS}${text}`;
const pct = (value: number): string => signed(String(Math.abs(Math.round(value * PERCENT))), value);
const score = (value: number): string => signed(Math.abs(value).toFixed(2), value);

/** "−13% [−22, −4]" (ratio) · "−0.09 [−0.15, −0.02]" (delta) · "≈ no clear difference" (EN §15 classification, FR-CMP-04). */
export function liftText(lift: LiftLike): string {
  if (lift.classification === "no_clear_difference") return "≈ no clear difference";
  const format = lift.kind === "ratio" ? pct : score;
  const unit = lift.kind === "ratio" ? "%" : "";
  const band = lift.p10 !== null && lift.p90 !== null ? ` [${format(lift.p10)}, ${format(lift.p90)}]` : " (no band)";
  return `${format(lift.median)}${unit}${band}`;
}

export function isHollow(lift: Pick<LiftLike, "classification">): boolean {
  return lift.classification === "no_clear_difference";
}

export function rankingLine(metricLabel: string, baseline: string, lifts: readonly LiftLike[]): string {
  if (lifts.every(isHollow)) return `No variant is distinguishable on ${metricLabel}.`;
  const order = [{ letter: baseline, median: 0 }, ...lifts.map((lift) => ({ letter: lift.variant, median: isHollow(lift) ? 0 : lift.median }))].toSorted(
    (a, b) => b.median - a.median,
  );
  return `${order.map((entry) => entry.letter).join(" > ")} on ${metricLabel}`;
}

/** Symmetric around 0 so "no difference" sits in the middle; steps 0.05 · 0.1 · 0.25. */
export function liftDomain(lifts: readonly LiftLike[]): readonly [number, number] {
  const extent = Math.max(
    MIN_EXTENT,
    ...lifts.flatMap((lift) => [lift.median, lift.p10 ?? lift.median, lift.p90 ?? lift.median].map(Math.abs)),
  );
  const step = extent <= SMALL_EXTENT ? SMALL_STEP : extent <= MID_EXTENT ? MID_STEP : LARGE_STEP;
  const bound = Math.round(Math.ceil(extent / step) * step * PERCENT) / PERCENT;
  return [-bound, bound];
}
