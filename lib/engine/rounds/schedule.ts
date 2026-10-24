// lib/engine/rounds/schedule.ts — round windows and simulated-time labels (ENGINE §6.1)
import type { ScheduleSpec } from "@/lib/engine/schemas";
import { ROUND_SCHEDULES } from "@/lib/templates";
import { ValidationError } from "@/lib/utils/errors";

import { SIM_CLOCK } from "../constants";

export const MAX_SCHEDULE_ROUNDS = 30;
export const MAX_ROUND_HOURS = 48;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
/** Rounds appended past a preset's list: 12 h for uniform-12h, 24 h for the launch-week presets. */
const UNIFORM_EXTRA_HOURS = 12;
const LAUNCH_EXTRA_HOURS = 24;

export type RoundWindow = {
  readonly round: number;
  readonly startMinute: number;
  readonly endMinute: number;
  readonly hours: number;
};

/** `rounds` truncates the preset's list; longer schedules append 24 h rounds (uniform-12h: 12 h). */
function presetHours(spec: Extract<ScheduleSpec, { kind: "preset" }>): number[] {
  const base = ROUND_SCHEDULES[spec.preset].hours;
  const rounds = spec.rounds ?? base.length;
  const extra = spec.preset === "uniform-12h" ? UNIFORM_EXTRA_HOURS : LAUNCH_EXTRA_HOURS;
  return rounds <= base.length
    ? base.slice(0, rounds)
    : [...base, ...Array.from({ length: rounds - base.length }, () => extra)];
}

/** Hours per round; ValidationError outside 1–30 rounds of 1–48 whole hours. */
export function scheduleHours(spec: ScheduleSpec): number[] {
  const hours = spec.kind === "custom" ? [...spec.hours] : presetHours(spec);
  if (hours.length < 1 || hours.length > MAX_SCHEDULE_ROUNDS)
    throw new ValidationError(`A schedule needs 1–${MAX_SCHEDULE_ROUNDS} rounds.`, {
      reason: "schedule_rounds",
      rounds: hours.length,
    });
  if (hours.some((h) => !Number.isInteger(h) || h < 1 || h > MAX_ROUND_HOURS))
    throw new ValidationError(`Every round lasts 1–${MAX_ROUND_HOURS} whole hours.`, {
      reason: "schedule_hours",
    });
  return hours;
}

/** start_1 = 540 (Day 1 09:00), end_r = start_r + 60·h_r, start_{r+1} = end_r. */
export function roundWindows(spec: ScheduleSpec): RoundWindow[] {
  return scheduleHours(spec).reduce<RoundWindow[]>((windows, hours, i) => {
    const startMinute = windows.at(-1)?.endMinute ?? SIM_CLOCK.firstRoundStartMinute;
    const window = {
      round: i + 1,
      startMinute,
      endMinute: startMinute + MINUTES_PER_HOUR * hours,
      hours,
    };
    return [...windows, window];
  }, []);
}

/** The round whose window [start, end) contains the minute, or null outside the schedule. */
export function roundForMinute(windows: readonly RoundWindow[], minute: number): number | null {
  return windows.find((w) => minute >= w.startMinute && minute < w.endMinute)?.round ?? null;
}

export function simDay(minute: number): number {
  return Math.floor(minute / SIM_CLOCK.minutesPerDay) + 1;
}

const twoDigits = (n: number): string => String(n).padStart(2, "0");

/** "Day 3 · 09:00"; negative minutes (seed posts) render as Day 0. */
export function simLabel(minute: number): string {
  const perDay = SIM_CLOCK.minutesPerDay;
  const ofDay = ((minute % perDay) + perDay) % perDay;
  const time = `${twoDigits(Math.floor(ofDay / MINUTES_PER_HOUR))}:${twoDigits(ofDay % MINUTES_PER_HOUR)}`;
  return `Day ${Math.max(0, simDay(minute))} · ${time}`;
}

/** Minute of "Day d · HH:MM" (API R14). */
export function eventMinute(day: number, time: string): number {
  const [hh, mm] = time.split(":").map(Number);
  return (day - 1) * SIM_CLOCK.minutesPerDay + (hh ?? 0) * MINUTES_PER_HOUR + (mm ?? 0);
}

/** Days covered: ceil(total hours / 24) (launch-week 8, extended 12, uniform-12h × 14 = 7). */
export function scheduleDays(windows: readonly RoundWindow[]): number {
  return Math.ceil(windows.reduce((s, w) => s + w.hours, 0) / HOURS_PER_DAY);
}
