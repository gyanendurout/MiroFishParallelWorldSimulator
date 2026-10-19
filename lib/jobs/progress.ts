import { AsyncLocalStorage } from "node:async_hooks";

import { getEnv, type LogLevel } from "@/lib/config/env";
import { JOB_LIMITS } from "@/lib/config/limits";
import { getDb, type Database } from "@/lib/db/client";
import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { JobProgressSchema, type JobProgress } from "@/lib/engine/schemas/common";
import type { InterviewStatus, ReportStatus } from "@/lib/engine/schemas/enums";
import type { RunProgress } from "@/lib/engine/schemas/progress";
import { ConflictError, NotFoundError } from "@/lib/utils/errors";

import type { Json, JobSubject, ProgressReporter } from "./driver";

/** The step a job event belongs to, carried through async calls (parallel steps stay separate). */
const stepStore = new AsyncLocalStorage<string>();
export const runInStep = <T>(stepId: string, fn: () => Promise<T>): Promise<T> =>
  stepStore.run(stepId, fn);
export const currentStepId = (): string | null => stepStore.getStore() ?? null;

interface SubjectRefs {
  readonly scenarioId: string;
  readonly runId: string | null;
}

async function resolveRefs(repos: Repositories, subject: JobSubject): Promise<SubjectRefs> {
  const missing = (): never => {
    throw new NotFoundError(`Job subject ${subject.kind} ${subject.id}`);
  };
  switch (subject.kind) {
    case "scenario":
      return { scenarioId: subject.id, runId: null };
    case "world":
      return {
        scenarioId: (await repos.worlds.findById(subject.id))?.scenarioId ?? missing(),
        runId: null,
      };
    case "run_group":
      return {
        scenarioId: (await repos.runGroups.findById(subject.id))?.scenarioId ?? missing(),
        runId: null,
      };
    case "run":
      return {
        scenarioId: (await repos.runs.findById(subject.id))?.scenarioId ?? missing(),
        runId: subject.id,
      };
    case "report":
      return {
        scenarioId: (await repos.reports.findHeader(subject.id))?.scenarioId ?? missing(),
        runId: null,
      };
    case "interview": {
      const interview = (await repos.interviews.findHeader(subject.id)) ?? missing();
      return { scenarioId: interview.scenarioId, runId: interview.runId };
    }
  }
}

const merged = (current: JobProgress | null, patch: Record<string, Json>, now: Date): JobProgress =>
  JobProgressSchema.parse({
    phase: "queued",
    done: 0,
    total: 0,
    ...current,
    ...patch,
    updatedAt: now.toISOString(),
  });

/** Report and interview states that accept progress; the conditional UPDATE re-checks them. */
const REPORT_WORKING: readonly ReportStatus[] = ["queued", "generating"];
const INTERVIEW_WORKING: readonly InterviewStatus[] = ["queued", "running"];

/** JobProgress writes for non-run subjects; skipped once the subject left its working states. */
async function updateJobProgress(
  repos: Repositories,
  subject: JobSubject,
  patch: Record<string, Json>,
  now: Date,
): Promise<void> {
  switch (subject.kind) {
    case "scenario": {
      const scenario = await repos.scenarios.findById(subject.id);
      if (scenario?.status === "ingesting")
        await repos.scenarios.update(subject.id, {
          progress: merged(scenario.progress, patch, now),
        });
      return;
    }
    case "world": {
      const world = await repos.worlds.findById(subject.id);
      if (world && (world.status === "queued" || world.status === "building"))
        await repos.worlds.update(subject.id, {
          progress: merged(world.progress, patch, now),
        });
      return;
    }
    case "report": {
      const report = await repos.reports.findHeader(subject.id);
      if (report && REPORT_WORKING.includes(report.status))
        await repos.reports.setProgress(
          subject.id,
          merged(report.progress, patch, now),
          REPORT_WORKING,
        );
      return;
    }
    case "interview": {
      const interview = await repos.interviews.findHeader(subject.id);
      if (interview && INTERVIEW_WORKING.includes(interview.status))
        await repos.interviews.setProgress(
          subject.id,
          merged(interview.progress, patch, now),
          INTERVIEW_WORKING,
        );
      return;
    }
    case "run":
      await repos.runs.mergeProgress(subject.id, patch as Partial<RunProgress>, now);
      return;
    case "run_group": // no progress column: its replicas report progress (plan decision D45)
  }
}

export interface ProgressOptions {
  readonly getDb: () => Promise<Database>;
  readonly subject: JobSubject;
  /** `debug` events are written only with LOG_LEVEL=debug (API.md section 5.2). */
  readonly logLevel: LogLevel;
  readonly now?: () => Date;
}

/** Progress object + job_events writer for one job execution (ARCHITECTURE.md section 7.2). */
export function createProgressReporter(options: ProgressOptions): ProgressReporter {
  const now = options.now ?? (() => new Date());
  let refs: Promise<SubjectRefs> | undefined;
  const repos = async (): Promise<Repositories> => createRepositories(await options.getDb());
  return {
    async update(patch) {
      await updateJobProgress(await repos(), options.subject, patch, now());
    },
    async log(level, code, message, data = {}) {
      if (level === "debug" && options.logLevel !== "debug") return;
      const r = await repos();
      // A found subject is cached; a failed lookup is not, so the next event tries again.
      refs ??= resolveRefs(r, options.subject).catch((error: unknown) => {
        refs = undefined;
        throw error;
      });
      const { scenarioId, runId } = await refs;
      const event = {
        scenarioId,
        refType: options.subject.kind,
        refId: options.subject.id,
        runId,
        stepId: currentStepId(),
      };
      await r.jobEvents.append({ ...event, level, code, message, data });
    },
  };
}

/** The production reporter: the process-wide database and LOG_LEVEL from the env. */
export function progressFor(subject: JobSubject): ProgressReporter {
  return createProgressReporter({ getDb, subject, logLevel: getEnv().LOG_LEVEL });
}

/** A running replica whose progress has not moved for 5 minutes is flagged in the UI (ARCHITECTURE.md section 11). */
export function isStalled(
  input: { readonly status: string; readonly updatedAt: string | Date },
  now: Date,
  thresholdMs: number = JOB_LIMITS.stallThresholdMs,
): boolean {
  return (
    input.status === "running" && now.getTime() - new Date(input.updatedAt).getTime() > thresholdMs
  );
}

/** Thrown at a step boundary when the run was cancelled; jobs translate it into a `cancelled` outcome. */
export class JobCancelledError extends ConflictError {
  constructor(runId: string) {
    super(`Run ${runId} was cancelled.`, "cancelled", "cancelled");
  }
}

/**
 * Every run step starts with this (API.md section 6.2), so both drivers stop at the same boundary.
 * It reads the run header only (id, status, cancel flag), never config or progress.
 */
export async function assertNotCancelled(db: Database, runId: string): Promise<void> {
  const run = await createRepositories(db).runs.findHeader(runId);
  if (!run) throw new NotFoundError("Run");
  if (run.cancelRequested || run.status === "cancelled") throw new JobCancelledError(runId);
}
