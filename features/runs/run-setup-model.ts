import type { z } from "zod";

import { formatRoundLabel, formatSimLabel } from "@/lib/utils/format";

import type { CreateRunGroupBody as CreateRunGroupWire, RunGroupDraft } from "./schemas";

/** The R14/R15 wire shapes as the client builds them (before the server applies defaults). */
export type RunDraftInput = z.input<typeof RunGroupDraft>;
export type CreateRunGroupBody = z.input<typeof CreateRunGroupWire>;
type DraftConfig = NonNullable<RunDraftInput["config"]>;

const FIRST_ROUND_MINUTE = 540; // Day 1 09:00 (ENGINE §6.1)
const MINUTES_PER_DAY = 1440;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;

export type ScheduleRow = Readonly<{
  round: number;
  hours: number;
  startMinute: number;
  start: string;
  label: string;
}>;
export type EventVariables = Readonly<Record<string, string | number | boolean>>;
export type RunEventForm = Readonly<NonNullable<RunDraftInput["events"]>[number]>;
export type ScheduleForm = NonNullable<DraftConfig["schedule"]>;
export type RunPresetId = "quick" | "standard" | "thorough" | "custom";
export type RunSetupForm = Readonly<{
  requestId: string;
  worldId: string;
  label: string;
  variables: EventVariables;
  preset: RunPresetId;
  schedule: ScheduleForm;
  replicas: number;
  maxActivePerRound: number;
  maxCostUsd: number;
  events: readonly RunEventForm[];
  baseSeed: number;
  paired: boolean;
  autoReport: boolean;
  clonedFromId?: string;
}>;

const shortStart = (minute: number): string =>
  formatSimLabel(minute).replace("Day ", "D").replace(" · ", " ");

export function scheduleRows(hours: readonly number[]): ScheduleRow[] {
  const starts = hours.reduce<number[]>(
    (acc, h, i) => [...acc, i === 0 ? FIRST_ROUND_MINUTE : (acc[i - 1] ?? 0) + (hours[i - 1] ?? 0) * MINUTES_PER_HOUR],
    [],
  );
  return hours.map((h, i) => {
    const startMinute = starts[i] ?? FIRST_ROUND_MINUTE;
    return {
      round: i + 1,
      hours: h,
      startMinute,
      start: shortStart(startMinute),
      label: formatRoundLabel(startMinute, h),
    };
  });
}

const totalHours = (hours: readonly number[]): number => hours.reduce((sum, h) => sum + h, 0);
const lastDay = (hours: readonly number[]): number =>
  Math.max(1, Math.ceil(totalHours(hours) / HOURS_PER_DAY));

export function scheduleSummary(hours: readonly number[]): string {
  return `${hours.length} rounds · ${totalHours(hours)} h · Days 1–${lastDay(hours)}`;
}

/** Event minute must fall inside [540, 540 + 60·Σhours) (API R14 `event_outside_schedule`). */
export function eventProblem(
  event: Readonly<{ day: number; time: string }>,
  hours: readonly number[],
): string | null {
  const [hh = 0, mm = 0] = event.time.split(":").map(Number);
  const minute = (event.day - 1) * MINUTES_PER_DAY + hh * MINUTES_PER_HOUR + mm;
  if (minute < FIRST_ROUND_MINUTE) {
    return `${formatSimLabel(minute)} is before the first round (${formatSimLabel(FIRST_ROUND_MINUTE)})`;
  }
  const end = FIRST_ROUND_MINUTE + MINUTES_PER_HOUR * totalHours(hours);
  return minute >= end ? `Day ${event.day} is outside Day 1–${lastDay(hours)}` : null;
}

export function replicaNote(replicas: number): string | null {
  return replicas < 3 ? "Bands need at least 3 replicas." : null;
}

/** API.md R14 body (without the server-resolved defaults). */
export function toCreateRunGroupBody(form: RunSetupForm): CreateRunGroupBody {
  return {
    requestId: form.requestId,
    worldId: form.worldId,
    variant: { label: form.label.trim(), description: "", variables: { ...form.variables } },
    config: {
      schedule: form.schedule,
      replicas: form.replicas,
      maxActivePerRound: form.maxActivePerRound,
      maxCostUsd: form.maxCostUsd,
      ...(form.preset === "custom" ? {} : { preset: form.preset }),
    },
    events: [...form.events],
    ...(form.paired ? { baseSeed: form.baseSeed } : {}),
    autoReport: form.autoReport,
    ...(form.clonedFromId ? { clonedFromId: form.clonedFromId } : {}),
  };
}

/** Why Start run is disabled, in words; null when it can start. */
export function startBlocker(
  form: Pick<RunSetupForm, "label" | "events">,
  eventProblems: readonly (string | null)[],
  overCap: boolean,
): string | null {
  if (form.label.trim() === "") return "Give the run a label.";
  if (eventProblems.some(Boolean)) return "Fix the events marked above.";
  if (form.events.some((e) => e.title.trim() === "" || e.content.trim() === "")) {
    return "Every event needs a title and content.";
  }
  return overCap ? "Over the group cost cap. Lower replicas or rounds." : null;
}

/** A variant draft (R14 body of the source group) as an editable form: label cleared, pairing kept (FR-EVT-05). */
export function formFromDraft(
  draft: RunDraftInput,
  requestId: string,
  fallbackSeed: number,
  fallback: Pick<RunSetupForm, "schedule" | "replicas" | "maxActivePerRound" | "maxCostUsd">,
): RunSetupForm {
  const config = draft.config ?? {};
  return {
    requestId,
    worldId: draft.worldId,
    label: "",
    variables: draft.variant.variables ?? {},
    preset: config.preset ?? "custom",
    schedule: config.schedule ?? fallback.schedule,
    replicas: config.replicas ?? fallback.replicas,
    maxActivePerRound: config.maxActivePerRound ?? fallback.maxActivePerRound,
    maxCostUsd: config.maxCostUsd ?? fallback.maxCostUsd,
    events: draft.events ?? [],
    baseSeed: draft.baseSeed ?? fallbackSeed,
    paired: draft.baseSeed !== undefined,
    autoReport: draft.autoReport ?? true,
    clonedFromId: draft.clonedFromId,
  };
}

/** The hour list a schedule form stands for; preset hours come from the server-side `expandSchedule`. */
export function hoursOf(
  schedule: ScheduleForm,
  presetHours: Readonly<Record<string, readonly number[]>>,
): readonly number[] {
  if (schedule.kind === "custom") return schedule.hours;
  const hours = presetHours[schedule.preset] ?? [];
  return schedule.rounds ? hours.slice(0, schedule.rounds) : hours;
}
