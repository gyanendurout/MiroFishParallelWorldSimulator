import { after } from "next/server";

import { vercelEnv } from "@/lib/config/runtime";
import { InternalError } from "@/lib/utils/errors";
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
import { jobErrorInfo, logJobFailure, writeJobFailure } from "../failure";
import { runInStep } from "../progress";

/**
 * Thrown by the `failOnce()` fault hook (tests only, ARCHITECTURE.md section 7.5). An AppError, so
 * its message, which names the step, is what the job's `error` event shows.
 */
export class InjectedStepFailure extends InternalError {
  constructor(stepName: string) {
    super(`Injected failure at step ${stepName}`);
    this.name = "InjectedStepFailure";
  }
}

/** Runs the queue task now or later, or throws without running it (after() outside a request). */
export type Scheduler = (task: () => Promise<void>) => void;
type LooseDefinition<E> = JobDefinition<JobEventName, E>;

/** The scheduler refused the queue task: nothing was enqueued (API.md sections 1 and 6.5). */
function notEnqueued(cause: unknown): InternalError {
  return new InternalError("The job could not be enqueued. Try again shortly.", { cause }, 503, {
    reason: "job_enqueue_failed",
  });
}

/**
 * On Vercel the queue runs inside `after()` (bounded by the calling route's maxDuration; env.ts
 * allows inline there only with the mock provider). Elsewhere it runs in the background of the process.
 * The queue task never rejects (InlineDriver handles every failure), so nothing is left unhandled.
 */
export const defaultScheduler: Scheduler = (task) => {
  if (vercelEnv() !== undefined) after(task);
  else void task();
};

/** What the step shim shares with its driver: injected faults and the step each error came from. */
interface StepHooks {
  readonly faults: Set<string>;
  readonly failedSteps: WeakMap<object, string>;
}

function stepContext(
  driver: InlineDriver<unknown>,
  progress: ProgressReporter,
  hooks: StepHooks,
): StepContext {
  const runStep: StepContext["runStep"] = (name, fn) =>
    runInStep(name, async () => {
      await progress.log("debug", "step.started", `Step ${name} started`);
      const started = performance.now();
      try {
        if (hooks.faults.delete(name)) throw new InjectedStepFailure(name);
        const output = await fn();
        await progress.log("info", "step.completed", `Step ${name} completed`, {
          ms: Math.round(performance.now() - started),
        });
        return output;
      } catch (error) {
        // The error event names the step an error came from (API.md section 5.2).
        if (error !== null && typeof error === "object" && !hooks.failedSteps.has(error))
          hooks.failedSteps.set(error, name);
        throw error;
      }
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

/**
 * In-process FIFO driver (API.md section 6.5): one job at a time, steps sequential, one attempt per
 * step (a failure goes straight to onFailure), dedupe by event id. Used for local dev, tests, CI and
 * mock-mode demos. Not durable: recover with Resume after a restart.
 */
export class InlineDriver<E> implements JobDriver {
  readonly kind = "inline" as const;
  private readonly queue: JobEvent[] = [];
  private readonly seen = new Set<string>();
  private readonly hooks: StepHooks = { faults: new Set(), failedSteps: new WeakMap() };
  private worker: Promise<void> | null = null;

  constructor(
    private readonly runtime: JobRuntime<E>,
    private readonly schedule: Scheduler = defaultScheduler,
  ) {}

  /**
   * Queues the events not seen before and starts the worker. When the scheduler refuses, the events
   * this call added are taken back (nothing runs for them later, and a retry with the same id is not
   * deduplicated away) and the call rejects with 503 `job_enqueue_failed`.
   */
  async enqueue(events: JobEvent | readonly JobEvent[]): Promise<void> {
    const added: JobEvent[] = [];
    for (const event of [events].flat()) {
      if (this.seen.has(event.id)) continue;
      this.seen.add(event.id);
      this.queue.push(event);
      added.push(event);
    }
    try {
      this.kick();
    } catch (error) {
      // A refusing scheduler never ran the task, so this call's events are still the queue's tail.
      for (const event of added) this.seen.delete(event.id);
      this.queue.splice(this.queue.length - added.length);
      throw error;
    }
  }

  /** Inline steps stop at their next assertNotCancelled; the database flag is the signal. */
  async requestCancel(): Promise<void> {}

  /** Test hook: the next execution of `stepName` throws InjectedStepFailure once. */
  failOnce(stepName: string): void {
    this.hooks.faults.add(stepName);
  }

  /**
   * Resolves when the queue is empty and no job is running. Each pass makes at most one schedule
   * attempt and a refusal rejects with the same 503, so drain() can never spin on a refusing scheduler.
   */
  async drain(): Promise<void> {
    while (this.worker || this.queue.length > 0) {
      this.kick();
      await this.worker;
    }
  }

  /**
   * Starts the worker unless one runs. A scheduler that throws (after() outside a request scope)
   * leaves no worker behind and is rethrown as 503 `job_enqueue_failed`, its error as the cause; the
   * caller logs it once (as API commands do), so the driver does not log it as well.
   */
  private kick(): void {
    if (this.worker || this.queue.length === 0) return;
    const { promise, resolve } = Promise.withResolvers<void>();
    this.worker = promise;
    const settle = (): void => {
      this.worker = null;
      resolve();
    };
    try {
      this.schedule(() => this.work(settle));
    } catch (error) {
      settle();
      throw notEnqueued(error);
    }
  }

  /** The queue task: runs every queued job in order, then settles the worker; it never rejects. */
  private async work(settle: () => void): Promise<void> {
    try {
      for (let next = this.queue.shift(); next; next = this.queue.shift()) await this.execute(next);
    } catch (error) {
      // execute() settles every job; this guard only keeps the task from ever rejecting.
      logger.error("inline driver: the queue worker failed", { err: error });
    } finally {
      settle();
    }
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
    try {
      const progress = this.runtime.createProgress(run.subject(event.data));
      const engine = await this.runtime.createEngine();
      const step = stepContext(this as InlineDriver<unknown>, progress, this.hooks);
      await run.handler({ event, step, progress, engine });
    } catch (error) {
      await this.fail(run, event, error);
    }
  }

  /**
   * The original error logged once, the job's single `error` event (with the message users may see),
   * then onFailure with a fresh engine; nothing here throws.
   */
  private async fail(run: LooseDefinition<E>, event: JobEvent, error: unknown): Promise<void> {
    const info = jobErrorInfo(error);
    const step =
      error !== null && typeof error === "object"
        ? (this.hooks.failedSteps.get(error) ?? null)
        : null;
    logJobFailure({ job: run.id, eventId: event.id, step, attempt: 1, err: error });
    await writeJobFailure(
      () => this.runtime.createProgress(run.subject(event.data)),
      { step, attempt: 1, message: info.message },
      run.id,
    );
    try {
      await run.onFailure({ event, error: info, engine: await this.runtime.createEngine() });
    } catch (failure) {
      logger.error("inline driver: onFailure failed", {
        job: run.id,
        eventId: event.id,
        err: failure,
      });
    }
  }
}
