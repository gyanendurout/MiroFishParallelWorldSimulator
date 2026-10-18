import type { InngestFunction } from "inngest";

import type { AnyJobDefinition, JobRuntime } from "../driver";
import { toInngestFunction } from "../drivers/inngest";
import { inngest } from "../inngest";
import { progressFor } from "../progress";

/**
 * The job registry (DESIGN.md section 3.1). Phase 1 ships it empty; T2.11 adds the six definitions
 * (extract-knowledge, build-world, start-run-group, run-simulation, generate-report, run-panel) and
 * replaces `createJobEngine` with the engine context factory.
 */
export const jobDefinitions: readonly AnyJobDefinition[] = [];

export async function createJobEngine(): Promise<unknown> {
  return undefined;
}

export const jobRuntime: JobRuntime = {
  definitions: jobDefinitions,
  createEngine: createJobEngine,
  createProgress: progressFor,
};

/** Inngest adapters served by app/api/inngest (same definitions as the inline driver). */
export const functions: readonly InngestFunction.Like[] = jobDefinitions.map((definition) =>
  toInngestFunction(inngest, definition, jobRuntime),
);
