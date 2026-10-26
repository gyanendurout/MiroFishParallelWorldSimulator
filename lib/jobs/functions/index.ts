// lib/jobs/functions/index.ts — driver-neutral definitions and the Inngest adapters served by /api/inngest
import type { InngestFunction } from "inngest";

import { getDb } from "@/lib/db/client";
import { buildEngineContext } from "@/lib/engine";

import type { AnyJobDefinition, JobRuntime } from "../driver";
import { toInngestFunction } from "../drivers/inngest";
import { inngest } from "../inngest";
import { progressFor } from "../progress";
import { getJobDriver } from "../runtime";
import { buildWorld } from "./build-world";
import { extractKnowledge } from "./extract-knowledge";
import { generateReport } from "./generate-report";
import { runPanel } from "./run-panel";
import { runSimulation } from "./run-simulation";
import { startRunGroup } from "./start-run-group";
import type { JobEngine } from "./steps";

export type { JobEngine } from "./steps";

/** The job registry (DESIGN.md section 3.1), in API §6.2 order. */
export const jobDefinitions: readonly AnyJobDefinition<JobEngine>[] = [
  extractKnowledge,
  buildWorld,
  startRunGroup,
  runSimulation,
  generateReport,
  runPanel,
];

/**
 * One engine per job execution (per request under Inngest; Lane B: cheap, never throws past the cached database): the cached
 * database and env; a fresh context and AI client for every step, with the step's deadline and warning handler.
 */
export async function createJobEngine(): Promise<JobEngine> {
  const db = await getDb();
  return {
    ctx: buildEngineContext({ db }),
    forStep: (signal, onWarning) => buildEngineContext({ db, signal, onWarning }),
    db,
    // getJobDriver is only called inside steps and failure handlers: runtime.ts imports this module (ES modules resolve the cycle).
    driver: getJobDriver,
  };
}

export const jobRuntime: JobRuntime<JobEngine> = {
  definitions: jobDefinitions,
  createEngine: createJobEngine,
  createProgress: progressFor,
};

/** Inngest adapters served by app/api/inngest (same definitions as the inline driver). */
export const functions: readonly InngestFunction.Like[] = jobDefinitions.map((definition) =>
  toInngestFunction(inngest, definition, jobRuntime),
);
