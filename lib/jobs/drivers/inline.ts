import { after } from "next/server";

import { vercelEnv } from "@/lib/config/runtime";
import { isAppError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";

import type {
  JobDefinition,
  JobDriver,
  JobEvent,
  JobEventName,
  JobRuntime,
  ProgressReporter,
  StepContext,
} from "../driver";
import { runInStep } from "../progress";

/** Thrown by the `failOnce()` fault hook (tests only, ARCHITECTURE.md section 7.5). */
export class InjectedStepFailure extends Error {
  constructor(stepName: string) {
    super(`Injected failure at step ${stepName}`);
    this.name = "InjectedStepFailure";
  }
}

export type Scheduler = (task: () => Promise<void>) => void;
type LooseDefinition<E> = JobDefinition<JobEventName, E>;

/**
 * On Vercel the queue runs inside `after()` (bounded by the calling route's maxDuration; env.ts
 * allows inline there only with the mock provider). Elsewhere it runs in the background of the process.
 */
export const defaultScheduler: Scheduler = (task) => {
  if (vercelEnv() !== undefined) after(task);
  else void task();
};

function stepContext(
  driver: InlineDriver<unknown>,
  progress: ProgressReporter,
  faults: Set<string>,
): StepContext {
  const runStep: StepContext["runStep"] = (name, fn) =>
    runInStep(name, async () => {
      await progress.log("debug", "step.started", `Step ${name} started`);
      if (faults.delete(name)) throw new InjectedStepFailure(name);
      const started = performance.now();
      const output = await fn();
      await progress.log("info", "step.completed", `Step ${name} completed`, {
        ms: Math.round(performance.now() - started),
      });
      return output;
    });
  return {
    runStep,
    runParallel: async (steps) => {
      const outputs = [];
      for (const s of steps) outputs.push(await runStep(s.name, s.fn));
      return outputs;
    },
    sendEvent: (_name, events) => driver.enqueue(events),
  };
}

const errorInfo = (error: unknown): { code: string; message: string } => ({
  code: isAppError(error) ? error.code : error instanceof Error ? error.name : "INTERNAL",
  message: error instanceof Error ? error.message : String(error),
});

/**
 * In-process FIFO driver (API.md section 6.5): one job at a time, steps sequential, one attempt per
 * step (a failure goes straight to onFailure), dedupe by event id. Used for local dev, tests, CI and
 * mock-mode demos. Not durable: recover with Resume after a restart.
 */
export class InlineDriver<E> implements JobDriver {
  readonly kind = "inline" as const;
  private readonly queue: JobEvent[] = [];
  private readonly seen = new Set<string>();
  private readonly faults = new Set<string>();
  private worker: Promise<void> | null = null;

  constructor(
    private readonly runtime: JobRuntime<E>,
    private readonly schedule: Scheduler = defaultScheduler,
  ) {}

  async enqueue(events: JobEvent | readonly JobEvent[]): Promise<void> {
    for (const event of [events].flat()) {
      if (this.seen.has(event.id)) continue;
      this.seen.add(event.id);
      this.queue.push(event);
    }
    this.kick();
  }

  /** Inline steps stop at their next assertNotCancelled; the database flag is the signal. */
  async requestCancel(): Promise<void> {}

  /** Test hook: the next execution of `stepName` throws InjectedStepFailure once. */
  failOnce(stepName: string): void {
    this.faults.add(stepName);
  }

  /** Resolves when the queue is empty and no job is running. */
  async drain(): Promise<void> {
    while (this.worker || this.queue.length > 0) {
      this.kick();
      await this.worker;
    }
  }

  private kick(): void {
    if (this.worker || this.queue.length === 0) return;
    this.worker = new Promise<void>((resolve) => {
      this.schedule(async () => {
        try {
          for (let next = this.queue.shift(); next; next = this.queue.shift())
            await this.execute(next);
        } finally {
          this.worker = null;
          resolve();
        }
      });
    });
  }

  private async execute(event: JobEvent): Promise<void> {
    const definition = this.runtime.definitions.find((d) => d.trigger === event.name);
    if (!definition) {
      logger.warn("inline driver: no job definition for event", {
        event: event.name,
        eventId: event.id,
      });
      return;
    }
    // A registry holds mixed triggers; the trigger match above makes this cast safe.
    const run = definition as unknown as LooseDefinition<E>;
    const engine = await this.runtime.createEngine();
    const progress = this.runtime.createProgress(run.subject(event.data));
    try {
      await run.handler({
        event,
        step: stepContext(this as InlineDriver<unknown>, progress, this.faults),
        progress,
        engine,
      });
    } catch (error) {
      await this.fail(run, event, error, progress, engine);
    }
  }

  private async fail(
    run: LooseDefinition<E>,
    event: JobEvent,
    error: unknown,
    progress: ProgressReporter,
    engine: E,
  ): Promise<void> {
    const info = errorInfo(error);
    try {
      await progress.log("error", "error", "The job failed.", {
        attempt: 1,
        message: info.message.slice(0, 500),
      });
      await run.onFailure({ event, error: info, engine });
    } catch (failure) {
      logger.error("inline driver: onFailure failed", {
        job: run.id,
        eventId: event.id,
        err: failure,
      });
    }
  }
}
