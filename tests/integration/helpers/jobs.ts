// tests/integration/helpers/jobs.ts — the six job definitions on an inline driver bound to a test engine
import type { JobRefType } from "@/lib/engine/schemas";
import type {
  JobDriver,
  JobEvent,
  JobRuntime,
  JobSubject,
  ProgressReporter,
} from "@/lib/jobs/driver";
import { InlineDriver } from "@/lib/jobs/drivers/inline";
import { jobDefinitions } from "@/lib/jobs/functions";
import type { JobEngine } from "@/lib/jobs/functions/steps";
import { createProgressReporter } from "@/lib/jobs/progress";

import type { TestEngine } from "./test-context";

type Bound = Pick<TestEngine, "ctx" | "db">;

/** Job events at debug level, so step.started is logged too (API §5.2). */
export const testProgress =
  (t: Bound) =>
  (subject: JobSubject): ProgressReporter =>
    createProgressReporter({ getDb: async () => t.db, subject, logLevel: "debug" });

/** The test's engine as a JobEngine: each step gets the test context (its mock or priced client) with the step's signal. */
export const testJobEngine = (t: Bound, driver: () => JobDriver): JobEngine => ({
  ctx: t.ctx,
  forStep: (signal) => ({ ...t.ctx, signal }),
  db: t.db,
  driver,
});

/** Production's definitions on the test's database and engine; follow-ups land on the same queue. */
export function createTestJobs(t: Bound): InlineDriver<JobEngine> {
  const holder: { driver?: InlineDriver<JobEngine> } = {};
  const self = (): JobDriver => {
    if (!holder.driver) throw new Error("the test driver is not ready");
    return holder.driver;
  };
  const runtime: JobRuntime<JobEngine> = {
    definitions: jobDefinitions,
    createEngine: async () => testJobEngine(t, self),
    createProgress: testProgress(t),
  };
  holder.driver = new InlineDriver(runtime);
  return holder.driver;
}

/** A driver that only records what it is asked to send. */
export function recordingDriver(): JobDriver & {
  readonly sent: JobEvent[];
  readonly cancels: string[];
} {
  const sent: JobEvent[] = [];
  const cancels: string[] = [];
  return {
    kind: "inline",
    sent,
    cancels,
    enqueue: async (events) => void sent.push(...[events].flat()),
    requestCancel: async (target) => void cancels.push(target.runId),
  };
}

/** The step ids of one subject's job events with `code`, in order. */
export async function stepLog(
  t: Bound,
  refType: JobRefType,
  refId: string,
  code: "step.started" | "step.completed",
): Promise<string[]> {
  return (await t.ctx.repos.jobEvents.list({ refType, refId, limit: 1000 }))
    .filter((e) => e.code === code)
    .map((e) => e.stepId ?? "");
}
