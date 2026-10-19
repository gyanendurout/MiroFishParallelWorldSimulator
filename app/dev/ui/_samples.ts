import { segmentColor, VIZ } from "@/components/charts/palette";
import type { TrajectorySeries } from "@/components/charts/trajectory-model";
import { toBandPoint, type BandPoint } from "@/components/charts/transforms";

/**
 * Deterministic sample data for the /dev/ui gallery (no randomness): the launch-week schedule (16 rounds, 192 h,
 * Day 1 09:00 → Day 9 09:00) and logistic awareness curves per segment.
 */
const LAUNCH_WEEK_HOURS = [6, 6, 6, 6, 8, 8, 8, 8, 8, 8, 12, 12, 24, 24, 24, 24];
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;
const MIDPOINT_ROUND = 6;
const STEEPNESS = 2;
const BAND_HALF = 0.05;
const REPLICAS = 3;

export const SCHEDULE_START = 540;
export const ROUND_ENDS: readonly number[] = LAUNCH_WEEK_HOURS.reduce<number[]>(
  (ends, hours) => [...ends, (ends.at(-1) ?? SCHEDULE_START) + hours * MINUTES_PER_HOUR],
  [],
);
export const SCHEDULE_END = ROUND_ENDS.at(-1) ?? SCHEDULE_START;
export const EVENTS = [
  { x: SCHEDULE_START, label: "Launch" },
  { x: 2 * MINUTES_PER_DAY + SCHEDULE_START, label: "Price reveal" },
] as const;

export const dayOf = (minute: number): number => Math.floor(minute / MINUTES_PER_DAY) + 1;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const logistic = (top: number, round: number): number =>
  top / (1 + Math.exp(-(round - MIDPOINT_ROUND) / STEEPNESS));

function curve(top: number, n = REPLICAS): BandPoint[] {
  return ROUND_ENDS.map((x, index) => {
    const median = logistic(top, index + 1);
    const half = n >= 2 ? BAND_HALF : 0;
    return toBandPoint(x, {
      median,
      p10: n >= 2 ? clamp01(median - half) : null,
      p90: n >= 2 ? clamp01(median + half) : null,
      n,
    });
  });
}

function series(id: string, label: string, color: string, top: number): TrajectorySeries {
  return { id, label, color, points: curve(top) };
}

export const SINGLE_SERIES = (color: string): readonly TrajectorySeries[] => [
  series("all", "All agents", color, 0.45),
];

export const SEGMENT_SERIES: readonly TrajectorySeries[] = [
  series("club", "Club players", segmentColor(1), 0.58),
  series("rec", "Recreational", segmentColor(2), 0.37),
  series("coaches", "Coaches", segmentColor(3), 0.47),
  series("value", "Value seekers", segmentColor(7), 0.26),
];

export const VARIANT_SERIES: readonly TrajectorySeries[] = [
  { ...series("a", "A · $199", VIZ.other, 0.36), role: "context" },
  { ...series("b", "B · $219", VIZ.signal, 0.29), role: "focus" },
  { ...series("c", "C · $239", VIZ.other, 0.21), role: "context" },
];

const SENTIMENT_WAVE = [
  0.04, 0.06, 0.09, 0.12, 0.1, 0.13, 0.15, 0.11, 0.12, 0.14, 0.12, 0.13, 0.12, 0.13, 0.12, 0.13,
];
const SENTIMENT_HALF = 0.06;

export const SENTIMENT_SERIES: readonly TrajectorySeries[] = [
  {
    id: "sentiment",
    label: "Mean sentiment",
    color: VIZ.ink,
    points: ROUND_ENDS.map((x, index) => {
      const median = SENTIMENT_WAVE[index] ?? 0;
      return toBandPoint(x, {
        median,
        p10: median - SENTIMENT_HALF,
        p90: median + SENTIMENT_HALF,
        n: REPLICAS,
      });
    }),
  },
];

export const EMPTY_SERIES: readonly TrajectorySeries[] = [
  { id: "intent", label: "Intent", color: VIZ.ink, points: [] },
];

export const AWARENESS_SPARK: readonly number[] = curve(0.45).map((point) => point.median ?? 0);
