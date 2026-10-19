import {
  formatPercent,
  formatPercentRange,
  formatPrice,
  formatSentiment,
  formatSentimentRange,
} from "@/lib/utils/format";

export type ValueUnit = "share" | "score" | "usd" | "count" | "index";
export type Tick = Readonly<{ value: number; label: string }>;

const LOCALE = "en-US";
const MINUTES_PER_DAY = 1440;
const COMPACT_FROM = 1000;
const DEFAULT_TICK_COUNT = 4;
const DEFAULT_DAY_TICKS = 12;
const NICE_STEPS = [1, 2, 2.5, 5, 10];
const SHARE_TICKS = [0, 0.25, 0.5, 0.75, 1];
const SCORE_TICKS = [-1, 0, 1];
const PRECISION = 1e9;
const integer = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const compactTick = new Intl.NumberFormat(LOCALE, {
  notation: "compact",
  maximumFractionDigits: 1,
});

const isWhole = (value: number): boolean =>
  value >= 1 && Number.isInteger(Math.round(value * PRECISION) / PRECISION);

/** Counts and indexes are whole numbers: a tick at 0.25 would be labelled "0". */
const isWholeUnit = (unit: ValueUnit): boolean => unit === "count" || unit === "index";

/** Round ticks covering [min, max] with a 1/2/2.5/5 × 10ⁿ step; whole-number steps only for `wholeSteps`. */
export function niceTicks(
  min: number,
  max: number,
  count = DEFAULT_TICK_COUNT,
  wholeSteps = false,
): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const candidates = NICE_STEPS.map((m) => m * magnitude).filter(
    (candidate) => !wholeSteps || isWhole(candidate),
  );
  const fallback = wholeSteps ? Math.max(1, 10 * magnitude) : 10 * magnitude;
  const step = candidates.find((candidate) => candidate >= raw) ?? fallback;
  const first = Math.floor(min / step) * step;
  const length = Math.round((Math.ceil(max / step) * step - first) / step) + 1;
  return Array.from({ length }, (_, i) => Math.round((first + i * step) * PRECISION) / PRECISION);
}

/** Fixed domains keep axes still while a run is live (UI §7.3). */
export function valueDomain(
  unit: ValueUnit,
  values: readonly number[] = [],
): readonly [number, number] {
  if (unit === "share") return [0, 1];
  if (unit === "score") return [-1, 1];
  const ticks = niceTicks(
    Math.min(0, ...values),
    Math.max(1, ...values),
    DEFAULT_TICK_COUNT,
    isWholeUnit(unit),
  );
  return [ticks[0] ?? 0, ticks.at(-1) ?? 1];
}

/** Clean ticks: 0/25/50/75/100% for shares, −1/0/+1 for scores, nice steps otherwise (UI §7.3). */
export function valueTicks(
  unit: ValueUnit,
  domain: readonly [number, number] = valueDomain(unit),
): number[] {
  if (unit === "share") return SHARE_TICKS;
  if (unit === "score") return SCORE_TICKS;
  return niceTicks(domain[0], domain[1], DEFAULT_TICK_COUNT, isWholeUnit(unit));
}

/** Axis tick text: tabular-friendly, compact from 1,000, true minus on scores. */
export function tickLabel(unit: ValueUnit, value: number): string {
  switch (unit) {
    case "share":
      return formatPercent(value);
    case "score":
      return value === 0 ? "0" : `${value > 0 ? "+" : "−"}${integer.format(Math.abs(value))}`;
    case "usd":
      return formatPrice(value);
    case "count":
      return Math.abs(value) >= COMPACT_FROM ? compactTick.format(value) : integer.format(value);
    case "index":
      return integer.format(value);
  }
}

/** Full-precision values for tooltips and table twins. */
export function formatValue(unit: ValueUnit, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  switch (unit) {
    case "share":
      return formatPercent(value);
    case "score":
      return formatSentiment(value);
    case "usd":
      return formatPrice(value);
    default:
      return integer.format(value);
  }
}

/** "36–47%" · "+0.09–0.24" · "$199–$249" */
export function formatBandRange(unit: ValueUnit, low: number, high: number): string {
  if (unit === "share") return formatPercentRange(low, high);
  if (unit === "score") return formatSentimentRange(low, high);
  return `${formatValue(unit, low)}–${formatValue(unit, high)}`;
}

/** Ticks at day starts across the schedule (the first at the schedule start), thinned to `maxTicks`. */
export function dayTicks(
  startMinute: number,
  endMinute: number,
  maxTicks = DEFAULT_DAY_TICKS,
): Tick[] {
  const firstDay = Math.floor(startMinute / MINUTES_PER_DAY) + 1;
  const lastDay = Math.floor((endMinute - 1) / MINUTES_PER_DAY) + 1;
  const days = Array.from({ length: Math.max(0, lastDay - firstDay + 1) }, (_, i) => firstDay + i);
  const stride = Math.max(1, Math.ceil(days.length / maxTicks));
  return days
    .filter((_, i) => i % stride === 0)
    .map((day) => ({
      value: Math.max(startMinute, (day - 1) * MINUTES_PER_DAY),
      label: `Day ${day}`,
    }));
}

/**
 * Keeps the first tick and every later tick at least `minGapPx` from the last one kept, measured in plot pixels,
 * so labels never collide however narrow the plot (the first schedule day is often a short one).
 */
export function thinTicksToFit(
  ticks: readonly Tick[],
  domain: readonly [number, number],
  widthPx: number,
  minGapPx: number,
): Tick[] {
  const span = domain[1] - domain[0];
  if (widthPx <= 0 || span <= 0) return [...ticks];
  const toPx = (value: number): number => ((value - domain[0]) / span) * widthPx;
  return ticks.reduce<Tick[]>((kept, tick) => {
    const last = kept.at(-1);
    return !last || toPx(tick.value) - toPx(last.value) >= minGapPx ? [...kept, tick] : kept;
  }, []);
}
