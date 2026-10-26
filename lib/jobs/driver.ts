import type { JobLevel } from "@/lib/engine/schemas/enums";
import type { Json } from "@/lib/utils/json";

import type { JobEvent, JobEventMap, JobEventName } from "./events";

/**
 * The job contract of ARCHITECTURE.md section 7.2, driver-neutral: drivers/inline.ts and
 * drivers/inngest.ts adapt the same JobDefinitions, so step names and job events are identical under
 * both (FR-MOCK-05). `E` is the engine context; T2.11 binds it to `EngineContext` from @/lib/engine.
 */
export type { Json };
export type { JobEvent, JobEventMap, JobEventName } from "./events";

/** Producer side, used by feature commands and the dispatcher. */
export interface JobDriver {
  readonly kind: "inngest" | "inline";
  enqueue(events: JobEvent | readonly JobEvent[]): Promise<void>;
  /** Best-effort stop signal; runs.cancel_requested in the database stays the source of truth. */
  requestCancel(target: {
    readonly runGroupId: string;
    readonly runId: string;
    /** The dispatch being cancelled: part of the event id (API.md section 6.1). */
    readonly dispatchCount?: number;
  }): Promise<void>;
}

/** Consumer side, built by the driver for every execution of a job. */
export interface StepContext {
  /** Runs fn once per job execution: memoized by name (Inngest), single attempt inline. */
  runStep<T extends Json>(name: string, fn: () => Promise<T>): Promise<T>;
  /** Independent steps: parallel under Inngest, sequential in array order inline. */
  runParallel<T extends Json>(
    steps: ReadonlyArray<{ readonly name: string; readonly fn: () => Promise<T> }>,
  ): Promise<T[]>;
  /** Emits events exactly once per job execution. */
  sendEvent(name: string, events: JobEvent | readonly JobEvent[]): Promise<void>;
}

export type JobSubject = {
  readonly kind: "scenario" | "world" | "run_group" | "run" | "report" | "interview";
  readonly id: string;
};

export interface ProgressReporter {
  /** Writes RunProgress (API.md section 5.1) or JobProgress (DM section 5); a no-op once the subject is terminal. */
  update(patch: Record<string, Json>): Promise<void>;
  /** Appends one job_events row with a stable code (API.md section 5.2); call only inside a step callback. */
  log(level: JobLevel, code: string, message: string, data?: Record<string, Json>): Promise<void>;
}

export type JobOutcome = {
  readonly status: "completed" | "completed_partial" | "cancelled" | "skipped";
  readonly reason?: string;
};

export interface JobDefinition<N extends JobEventName = JobEventName, E = unknown> {
  /** Inngest function id, kebab-case, never renamed. */
  readonly id: string;
  readonly trigger: N;
  /** Explicit even though Inngest defaults to 3. */
  readonly retries: 0 | 1 | 2 | 3;
  /** At most 2 constraints (Inngest limit). */
  readonly concurrency: readonly { readonly limit: number; readonly key?: string }[];
  /** True for run-simulation: cancelOn run/cancel.requested with the same runId. */
  readonly cancelOnRunId?: boolean;
  subject(data: JobEventMap[N]): JobSubject;
  handler(ctx: {
    event: JobEvent<N>;
    step: StepContext;
    progress: ProgressReporter;
    engine: E;
  }): Promise<JobOutcome>;
  /**
   * After the last attempt: aggregate failed with ErrorInfo, follow-up transitions. The driver has
   * already written the job's single `error` job event; onFailure never writes another.
   */
  onFailure(ctx: {
    event: JobEvent<N>;
    error: { code: string; message: string };
    engine: E;
  }): Promise<void>;
}

/** Any definition, whatever its trigger (registries hold mixed triggers). */
export type AnyJobDefinition<E = unknown> = {
  [N in JobEventName]: JobDefinition<N, E>;
}[JobEventName];

/** What both drivers need to execute definitions. */
export interface JobRuntime<E = unknown> {
  readonly definitions: readonly AnyJobDefinition<E>[];
  createEngine(): Promise<E>;
  createProgress(subject: JobSubject): ProgressReporter;
}

/** The process-wide driver for JOB_DRIVER (implementation in ./runtime.ts, which needs the drivers). */
export { getJobDriver, resetJobDriver } from "./runtime";
