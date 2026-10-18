import { z } from "zod";

import { WorldVarsSchema } from "./common";
import { RunPresetEnum, SchedulePresetEnum } from "./enums";

/** `run_groups.variant`, `run_groups.config` / `runs.config` (DATA_MODEL.md section 5). */
export const ScheduleSpecSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("preset"),
    preset: SchedulePresetEnum,
    rounds: z.int().min(1).max(30).optional(),
  }),
  z.object({ kind: z.literal("custom"), hours: z.array(z.int().min(1).max(48)).min(1).max(30) }),
]);
export type ScheduleSpec = z.infer<typeof ScheduleSpecSchema>;

export const VariantSchema = z.object({
  label: z.string().trim().min(1).max(40),
  description: z.string().max(400).default(""),
  variables: WorldVarsSchema.default({}),
});
export type Variant = z.infer<typeof VariantSchema>;

const ModelId = z.string().min(1).max(100);
export const RunConfigSchema = z.object({
  schedule: ScheduleSpecSchema,
  replicas: z.int().min(1).max(7),
  maxActivePerRound: z.int().min(5).max(120),
  models: z.object({ agent: ModelId, analyst: ModelId, writer: ModelId }),
  preset: z.union([RunPresetEnum, z.literal("custom")]),
  maxCostUsd: z.number().min(0.01).max(50),
  maxGroupCostUsd: z.number().min(0.01).max(200),
  narrativeEvery: z.int().min(2).max(10).default(4),
  promptVersions: z.record(z.string(), z.string()).optional(),
});
export type RunConfig = z.infer<typeof RunConfigSchema>;
