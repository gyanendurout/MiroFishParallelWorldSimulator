// lib/jobs/functions/steps.ts — engine steps inside driver steps (plan decision D3) with the step deadline (Lane A re-review)
import type { AiWarningSink } from "@/lib/ai/structured";
import { STEP_BUDGET_S } from "@/lib/config/limits";
import type { Database } from "@/lib/db/client";
import { stepWarningSink, type EngineContext, type Json, type StepResult } from "@/lib/engine";

import type { JobDriver, ProgressReporter, StepContext } from "../driver";

const MS_PER_SECOND = 1_000;

/** The `engine` of every job definition (JobRuntime<JobEngine>). */
export interface JobEngine {
  /** Reads outside steps and the failure handlers (no model calls). */
  readonly ctx: EngineContext;
  /**
   * One step's context: a fresh AI client (limiter, mock cache, price warnings), the step's deadline signal and its
   * warning handler (a ledger failure becomes a warn job event and a charge, G1 ruling).
   */
  forStep(signal: AbortSignal, onWarning: AiWarningSink): EngineContext;
  /** dispatchQueuedRuns runs on the engine's database (tests pass their own PGlite). */
  readonly db: Database;
  /** Resolved inside steps and failure handlers, never at module load: runtime.ts imports this registry (Lane B note). */
  readonly driver: () => JobDriver;
}

export type JobScope = {
  readonly step: StepContext;
  readonly progress: ProgressReporter;
  readonly engine: JobEngine;
};
export type StepFn<S extends Json> = (ctx: EngineContext) => Promise<StepResult<S>>;

/** The step's domain events become job events (with the step id) and its progress patch is applied; only the summary is memoised. */
async function settle<S extends Json>(progress: ProgressReporter, out: StepResult<S>): Promise<S> {
  for (const e of out.events) await progress.log(e.level, e.code, e.message, e.data);
  if (out.progress) await progress.update(out.progress);
  return out.summary;
}

/** The warning handler of one step: warn job events go through the job's reporter, inside the step (so they carry its id). */
function warningsFor(job: JobScope): AiWarningSink {
  return stepWarningSink({
    repos: job.engine.ctx.repos,
    log: job.engine.ctx.log,
    report: (event) => job.progress.log("warn", event.code, event.message, { ...event.data }),
  });
}

/** One AbortController per step: its calls stop at the step budget or at the step's first failure. */
async function withDeadline<S extends Json>(job: JobScope, fn: StepFn<S>): Promise<S> {
  const controller = new AbortController();
  const signal = AbortSignal.any([
    AbortSignal.timeout(STEP_BUDGET_S * MS_PER_SECOND),
    controller.signal,
  ]);
  const ctx = job.engine.forStep(signal, warningsFor(job));
  try {
    return await settle(job.progress, await fn(ctx));
  } catch (error) {
    controller.abort(error);
    throw error;
  }
}

export function engineStep<S extends Json>(job: JobScope, name: string, fn: StepFn<S>): Promise<S> {
  return job.step.runStep(name, () => withDeadline(job, fn));
}

/** Independent engine steps (`extract-batch-NN`, `agents-batch-NN`, `section-*`): parallel under Inngest, in order inline. */
export function engineSteps<S extends Json>(
  job: JobScope,
  steps: readonly { readonly name: string; readonly fn: StepFn<S> }[],
): Promise<S[]> {
  return job.step.runParallel(
    steps.map((s) => ({ name: s.name, fn: () => withDeadline(job, s.fn) })),
  );
}

/** 1..count, for numbered steps. */
export const numbered = (count: number): number[] => Array.from({ length: count }, (_, i) => i + 1);
