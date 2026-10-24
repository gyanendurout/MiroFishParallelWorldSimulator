/**
 * Display formatting for every screen (docs/UI_DESIGN_SYSTEM.md §8.3–§8.4, §11.2) and the engine's sim-time
 * labels (ENGINE.md §6.1). Pure and deterministic: callers pass `now` and, in tests, a time zone; the locale is
 * fixed to en-US so server and client renders match. The engine's Markdown export should use `shortId` from
 * here (phase 4 plan G3).
 */
const LOCALE = "en-US";
const MINUTES_PER_DAY = 1_440;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const DOT = "·";
const MINUS = "−";
const EN_DASH = "–";
const COMPACT_FROM = 10_000;
const SMALLEST_CENT = 0.005;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3_600;
const SECONDS_PER_DAY = 86_400;
const MS_PER_SECOND = 1_000;
const PERCENT = 100;

export type DayPart = "morning" | "afternoon" | "evening" | "night";
export type Likelihood = Readonly<{ word: string; dots: 0 | 1 | 2 | 3 | 4 }>;
export type ConfidenceLevel = "High" | "Moderate" | "Low";
export type TimeOptions = Readonly<{ now: number; timeZone?: string }>;

const integer = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const pad2 = (n: number): string => String(n).padStart(2, "0");
const minuteOfDay = (minute: number): number =>
  ((Math.floor(minute) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
/** Minute 0 is Day 1 00:00; seed posts (negative minutes) belong to Day 0. */
const simDayOf = (minute: number): number =>
  minute < 0 ? 0 : Math.floor(minute / MINUTES_PER_DAY) + 1;
const clock = (minute: number): string => {
  const ofDay = minuteOfDay(minute);
  return `${pad2(Math.floor(ofDay / MINUTES_PER_HOUR))}:${pad2(ofDay % MINUTES_PER_HOUR)}`;
};
/** Halves round away from zero, so +0.005 and −0.005 both move one step out (Math.round alone is lopsided). */
const roundTo = (value: number, digits: number): number =>
  (Math.sign(value) * Math.round(Math.abs(value) * 10 ** digits)) / 10 ** digits;
/** What a number formatter shows for NaN or ±Infinity, instead of "NaN%" or "$NaN". */
const MISSING = "—";

/**
 * Display label of a simulated minute (ENGINE.md section 6.1): minute 0 is Day 1 00:00, so 3,460 is
 * "Day 3 · 09:40". Seed posts have negative minutes and show as "Day 0 · HH:MM".
 */
export function formatSimLabel(simMinute: number): string {
  const minute = Math.floor(simMinute);
  return `Day ${simDayOf(minute)} ${DOT} ${clock(minute)}`;
}

/** UI §11.2: morning 06–11:59 · afternoon 12–17:59 · evening 18–21:59 · night 22–05:59. */
export function dayPart(minute: number): DayPart {
  const hour = Math.floor(minuteOfDay(minute) / MINUTES_PER_HOUR);
  if (hour >= 6 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  if (hour >= 18 && hour < 22) return "evening";
  return "night";
}

/** "Day 3 · afternoon"; rounds of 24 h or more read "Day 6" or "Days 9–10" (phase 4 plan PD-12). */
export function formatRoundLabel(startMinute: number, hours: number): string {
  const day = simDayOf(startMinute);
  if (hours < HOURS_PER_DAY) return `Day ${day} ${DOT} ${dayPart(startMinute)}`;
  const days = Math.max(1, Math.round(hours / HOURS_PER_DAY));
  return days === 1 ? `Day ${day}` : `Days ${day}${EN_DASH}${day + days - 1}`;
}

/** "R09 · Day 3 · afternoon (17:00–01:00)" */
export function formatRoundTooltip(round: number, startMinute: number, hours: number): string {
  const span = `${clock(startMinute)}${EN_DASH}${clock(startMinute + hours * MINUTES_PER_HOUR)}`;
  return `R${pad2(round)} ${DOT} ${formatRoundLabel(startMinute, hours)} (${span})`;
}

/** "R08/16" */
export function formatRoundTicker(round: number, total: number): string {
  return `R${pad2(round)}/${pad2(total)}`;
}

/** 0 decimals from 10%, 1 decimal below (UI §8.3); "0" for anything that rounds to 0.0. */
function percentNumber(share: number): string {
  const pct = share * PERCENT;
  const tenth = roundTo(pct, 1);
  if (tenth === 0) return "0";
  return Math.abs(tenth) >= 10 ? integer.format(Math.round(pct)) : tenth.toFixed(1);
}

/** 34% · 4.5% · 0% (share in 0..1) */
export function formatPercent(share: number): string {
  if (!Number.isFinite(share)) return MISSING;
  return `${percentNumber(share)}%`;
}

/** 23–31% */
export function formatPercentRange(low: number, high: number): string {
  return `${percentNumber(low)}${EN_DASH}${percentNumber(high)}%`;
}

/** +8% · −13% · 0% */
export function formatSignedPercent(share: number): string {
  if (!Number.isFinite(share)) return MISSING;
  const body = percentNumber(Math.abs(share));
  if (body === "0") return "0%";
  return `${share > 0 ? "+" : MINUS}${body}%`;
}

/** ▲ 6 pts · ▼ 4 pts · 0 pts (difference of two shares) */
export function formatPointsDelta(delta: number): string {
  const points = Math.round(Math.abs(delta) * PERCENT);
  if (points === 0) return "0 pts";
  return `${delta > 0 ? "▲" : "▼"} ${points} pts`;
}

/** +0.32 · −0.18 (true minus) · 0.00 */
export function formatSentiment(value: number): string {
  if (!Number.isFinite(value)) return MISSING;
  const rounded = roundTo(value, 2);
  if (rounded === 0) return "0.00";
  return `${rounded > 0 ? "+" : MINUS}${Math.abs(rounded).toFixed(2)}`;
}

/** ▲ 0.04 · ▼ 0.04 · 0.00 (change of a signed score) */
export function formatScoreDelta(delta: number): string {
  if (!Number.isFinite(delta)) return MISSING;
  const rounded = roundTo(delta, 2);
  if (rounded === 0) return "0.00";
  return `${rounded > 0 ? "▲" : "▼"} ${Math.abs(rounded).toFixed(2)}`;
}

/** +0.09–0.24 · −0.05–+0.24 (the high end repeats its sign only when the range crosses zero) */
export function formatSentimentRange(low: number, high: number): string {
  const tail =
    low >= 0 && high >= 0 ? Math.abs(roundTo(high, 2)).toFixed(2) : formatSentiment(high);
  return `${formatSentiment(low)}${EN_DASH}${tail}`;
}

/** 1,284 */
export function formatCount(n: number): string {
  if (!Number.isFinite(n)) return MISSING;
  return integer.format(n);
}

/** Tiles only: 1,284 · 12.9K */
export function formatCompactCount(n: number): string {
  if (!Number.isFinite(n)) return MISSING;
  return Math.abs(n) < COMPACT_FROM ? integer.format(n) : compact.format(n);
}

/** $1.84 · < $0.01 for tiny non-zero amounts */
export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount)) return MISSING;
  return amount > 0 && amount < SMALLEST_CENT ? "< $0.01" : usd.format(amount);
}

/** Per-call cost in logs: $0.0042 */
export function formatUsdPrecise(amount: number): string {
  return `$${amount.toFixed(4)}`;
}

/** Product price: $219 · $219.50 */
export function formatPrice(amount: number): string {
  if (!Number.isFinite(amount)) return MISSING;
  const value = amount === 0 ? 0 : amount; // −0 would print "$-0"
  return Number.isInteger(value) ? `$${integer.format(value)}` : usd.format(value);
}

/** 42 s · 4 min 12 s · 2 h · 1 h 5 min */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total < SECONDS_PER_MINUTE) return `${total} s`;
  if (total < SECONDS_PER_HOUR) {
    const rest = total % SECONDS_PER_MINUTE;
    const minutes = Math.floor(total / SECONDS_PER_MINUTE);
    return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
  }
  const minutes = Math.round(total / SECONDS_PER_MINUTE);
  const rest = minutes % MINUTES_PER_HOUR;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** ~3 min left · < 1 min left · "" when unknown */
export function formatEta(seconds: number | null): string {
  if (seconds === null) return "";
  return seconds < SECONDS_PER_MINUTE
    ? "< 1 min left"
    : `~${Math.round(seconds / SECONDS_PER_MINUTE)} min left`;
}

/** "12 min ago" under 24 h, then "Oct 16, 14:32" */
export function formatRelativeTime(iso: string, { now, timeZone }: TimeOptions): string {
  const elapsed = Math.max(0, now - Date.parse(iso)) / MS_PER_SECOND;
  if (elapsed < SECONDS_PER_MINUTE) return "just now";
  if (elapsed < SECONDS_PER_HOUR) return `${Math.floor(elapsed / SECONDS_PER_MINUTE)} min ago`;
  if (elapsed < SECONDS_PER_DAY) return `${Math.floor(elapsed / SECONDS_PER_HOUR)} h ago`;
  const format = new Intl.DateTimeFormat(LOCALE, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
  return format.format(new Date(iso));
}

/** "Oct 18, 2026" */
export function formatDate(iso: string, timeZone?: string): string {
  const format = new Intl.DateTimeFormat(LOCALE, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone,
  });
  return format.format(new Date(iso));
}

/** "12:41" (wizard "Saved · 12:41", draft restore) */
export function formatClockTime(iso: string, timeZone?: string): string {
  const format = new Intl.DateTimeFormat(LOCALE, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
  return format.format(new Date(iso));
}

/** "14:32:05.120" (log drawer) */
export function formatLogClock(iso: string, timeZone?: string): string {
  const format = new Intl.DateTimeFormat(LOCALE, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
    hourCycle: "h23",
    timeZone,
  });
  return format.format(new Date(iso));
}

/** 4-character id for UI and print: last 4 hex chars (UUID v7 prefixes are timestamps; plan G3). */
export function shortId(id: string): string {
  return id
    .replace(/[^0-9a-f]/gi, "")
    .slice(-4)
    .toLowerCase();
}

/** "Dana Ruiz" → "DR"; one word → its first two letters; blank → "?". */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  // Code points, not UTF-16 units, so an emoji or astral letter is never split into half a surrogate pair.
  const first = Array.from(words[0] ?? "");
  const last = Array.from(words.at(-1) ?? "");
  const letters =
    words.length === 1 ? first.slice(0, 2).join("") : `${first[0] ?? ""}${last[0] ?? ""}`;
  return letters.toUpperCase();
}

/** UI §8.4 likelihood words and 4-dot meter. */
export function likelihoodOf(probability: number): Likelihood {
  if (probability >= 0.9) return { word: "Almost certain", dots: 4 };
  if (probability >= 0.66) return { word: "Likely", dots: 3 };
  if (probability >= 0.34) return { word: "Uncertain", dots: 2 };
  if (probability > 0.1) return { word: "Unlikely", dots: 1 };
  return { word: "Very unlikely", dots: 0 };
}

/** UI §8.4 / ENGINE §17.4: High ≥ 0.75 · Moderate 0.50–0.74 · Low < 0.50. */
export function confidenceLevel(value: number): ConfidenceLevel {
  if (value >= 0.75) return "High";
  if (value >= 0.5) return "Moderate";
  return "Low";
}
