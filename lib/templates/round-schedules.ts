import { z } from "zod";

import type { RunPreset, SchedulePreset } from "@/lib/engine/schemas/enums";
import {
  RunPresetDefSchema,
  SchedulePresetDefSchema,
  type RunPresetDef,
  type SchedulePresetDef,
} from "@/lib/engine/schemas/templates";

import { deepFreeze } from "./freeze";

/**
 * Round-schedule and run presets (ENGINE.md sections 6.1-6.2): data only; window maths lives in
 * lib/engine/rounds/schedule.ts (Phase 2).
 */
const LAUNCH_WEEK = [6, 6, 6, 6, 8, 8, 8, 8, 8, 8, 12, 12, 24, 24, 24, 24];

const RAW_SCHEDULES = [
  { id: "launch-week", label: "Launch week", hours: LAUNCH_WEEK },
  {
    id: "launch-week-extended",
    label: "Launch week, extended",
    hours: [...LAUNCH_WEEK, 24, 24, 24, 24],
  },
  { id: "uniform-12h", label: "Uniform 12 h", hours: Array.from({ length: 14 }, () => 12) },
] satisfies readonly z.input<typeof SchedulePresetDefSchema>[];

export const ROUND_SCHEDULES: Readonly<Record<SchedulePreset, SchedulePresetDef>> = deepFreeze(
  Object.fromEntries(
    z
      .array(SchedulePresetDefSchema)
      .parse(RAW_SCHEDULES)
      .map((s) => [s.id, s]),
  ) as Record<SchedulePreset, SchedulePresetDef>,
);

/** First round starts on Day 1 at 09:00 (simulated minute 540). */
export const FIRST_ROUND_START_MINUTE = 540;

const RAW_RUN_PRESETS = [
  {
    id: "quick",
    label: "Quick",
    size: 40,
    replicas: 1,
    schedule: { kind: "preset", preset: "uniform-12h", rounds: 8 },
  },
  {
    id: "standard",
    label: "Standard",
    size: 80,
    replicas: 3,
    schedule: { kind: "preset", preset: "launch-week", rounds: 16 },
  },
  {
    id: "thorough",
    label: "Thorough",
    size: 150,
    replicas: 5,
    schedule: { kind: "preset", preset: "launch-week-extended", rounds: 20 },
  },
] satisfies readonly z.input<typeof RunPresetDefSchema>[];

export const RUN_PRESETS: Readonly<Record<RunPreset, RunPresetDef>> = deepFreeze(
  Object.fromEntries(
    z
      .array(RunPresetDefSchema)
      .parse(RAW_RUN_PRESETS)
      .map((p) => [p.id, p]),
  ) as Record<RunPreset, RunPresetDef>,
);
