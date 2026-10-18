import { z } from "zod";

import { IsoDateTimeSchema } from "./common";

/** `runs.progress` (API.md section 5.1); `version` is bumped on every write (ETag component). */
export const RUN_PHASES = [
  "queued",
  "init",
  "events",
  "turns",
  "settle",
  "narratives",
  "finalize",
  "done",
  "cancelled",
  "failed",
] as const;
export const RunPhaseEnum = z.enum(RUN_PHASES);
export type RunPhase = z.infer<typeof RunPhaseEnum>;

const count = z.int().min(0);
export const RunProgressSchema = z.object({
  version: count,
  phase: RunPhaseEnum,
  round: count,
  totalRounds: count,
  batch: count,
  totalBatches: count,
  stepsDone: count,
  stepsPlanned: count,
  simLabel: z.string().max(40),
  activeAgents: count,
  llmCalls: count,
  costSoFarUsd: z.number().min(0),
  projectedCostUsd: z.number().min(0),
  etaSeconds: z.number().min(0).nullable(),
  lastStepMs: z.number().min(0).nullable(),
  startedAt: IsoDateTimeSchema.nullable(),
  updatedAt: IsoDateTimeSchema,
  message: z.string().max(200),
});
export type RunProgress = z.infer<typeof RunProgressSchema>;

/** The progress a replica starts with when its run group is created. */
export function initialRunProgress(now: Date, totalRounds: number): RunProgress {
  return {
    version: 0,
    phase: "queued",
    round: 0,
    totalRounds,
    batch: 0,
    totalBatches: 0,
    stepsDone: 0,
    stepsPlanned: 0,
    simLabel: "",
    activeAgents: 0,
    llmCalls: 0,
    costSoFarUsd: 0,
    projectedCostUsd: 0,
    etaSeconds: null,
    lastStepMs: null,
    startedAt: null,
    updatedAt: now.toISOString(),
    message: "Queued",
  };
}
