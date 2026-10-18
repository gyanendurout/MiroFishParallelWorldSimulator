import { NonRetriableError, RetryAfterError, type Inngest, type InngestFunction } from "inngest";
import { ZodError } from "zod";

import { isAppError } from "@/lib/utils/errors";

import type {
  Json,
  JobDefinition,
  JobDriver,
  JobEvent,
  JobEventName,
  JobRuntime,
  ProgressReporter,
  StepContext,
} from "../driver";
import { JOB_EVENT_SCHEMAS, eventIds, parseJobEvent } from "../events";
import { runInStep } from "../progress";

/** `cancelOn` for run-simulation (ARCHITECTURE.md section 7.6; `match` is deprecated in 4.24). */
export const RUN_CANCEL_ON = [
  { event: "run/cancel.requested", if: "async.data.runId == event.data.runId" },
] as const;

const toWire = (events: JobEvent | readonly JobEvent[]) =>
  [events].flat().map((e) => ({ id: e.id, name: e.name, data: e.data }));

/** Producer side: `inngest.send`, the event id becomes Inngest's 24 h dedupe key. */
export class InngestDriver implements JobDriver {
  readonly kind = "inngest" as const;

  constructor(private readonly client: Inngest) {}

  async enqueue(events: JobEvent | readonly JobEvent[]): Promise<void> {
    const wire = toWire(events);
    if (wire.length > 0) await this.client.send(wire);
  }

  async requestCancel(target: {
    readonly runGroupId: string;
    readonly runId: string;
  }): Promise<void> {
    await this.client.send({
      id: eventIds.runCancel(target.runId),
      name: "run/cancel.requested",
      data: target,
    });
  }
}

/** How long Inngest waits before retrying a step that hit a 429 limit. */
export const THROTTLED_RETRY_AFTER_MS = 30_000;

/** Non-retryable app errors stop Inngest's retries; 429 limits wait before the retry (ARCHITECTURE.md 7.5). */
export function toInngestError(error: unknown): unknown {
  if (error instanceof ZodError)
    return new NonRetriableError("Invalid job input.", { cause: error });
  if (!isAppError(error)) return error;
  if (error.status === 429)
    return new RetryAfterError(error.message, THROTTLED_RETRY_AFTER_MS, { cause: error });
  return error.retryable ? error : new NonRetriableError(error.message, { cause: error });
}

type Limit = { limit: number; key?: string };
/** Inngest takes one constraint or a pair (at most two per function). */
const concurrencyOf = (list: readonly Limit[]): Limit | [Limit, Limit] | undefined => {
  const [first, second] = list;
  if (!first) return undefined;
  return second ? [{ ...first }, { ...second }] : { ...first };
};

type InngestStep = Parameters<Parameters<Inngest["createFunction"]>[1]>[0]["step"];

function stepContext(step: InngestStep, progress: ProgressReporter, attempt: number): StepContext {
  const runStep: StepContext["runStep"] = async (name, fn) =>
    (await step.run(name, () =>
      runInStep(name, async () => {
        if (attempt > 0)
          await progress.log("warn", "step.retry", `Retrying step ${name}`, {
            attempt: attempt + 1,
          });
        await progress.log("debug", "step.started", `Step ${name} started`);
        const started = performance.now();
        try {
          const output = await fn();
          await progress.log("info", "step.completed", `Step ${name} completed`, {
            ms: Math.round(performance.now() - started),
          });
          return output;
        } catch (error) {
          throw toInngestError(error);
        }
      }),
    )) as Awaited<ReturnType<typeof fn>>;
  return {
    runStep,
    runParallel: (steps) => Promise.all(steps.map((s) => runStep(s.name, s.fn))),
    sendEvent: async (name, events) => {
      await step.sendEvent(name, toWire(events));
    },
  };
}

/** Builds the Inngest function for a driver-neutral definition (options per API.md section 6.2). */
export function toInngestFunction<N extends JobEventName, E>(
  client: Inngest,
  definition: JobDefinition<N, E>,
  runtime: Pick<JobRuntime<E>, "createEngine" | "createProgress">,
): InngestFunction.Like {
  return client.createFunction(
    {
      id: definition.id,
      triggers: { event: definition.trigger },
      retries: definition.retries,
      concurrency: concurrencyOf(definition.concurrency),
      ...(definition.cancelOnRunId ? { cancelOn: RUN_CANCEL_ON.map((c) => ({ ...c })) } : {}),
      onFailure: async ({ event, error }) => {
        const failed = event.data.event;
        const original = parseJobEvent(definition.trigger, { id: failed.id, data: failed.data });
        const info = {
          code: isAppError(error.cause) ? error.cause.code : error.name,
          message: error.message,
        };
        await definition.onFailure({
          event: original,
          error: info,
          engine: await runtime.createEngine(),
        });
      },
    },
    async ({ event, step, attempt }) => {
      const parsed = parseJobEvent(definition.trigger, event);
      const progress = runtime.createProgress(definition.subject(parsed.data));
      const outcome = await definition.handler({
        event: parsed,
        step: stepContext(step, progress, attempt),
        progress,
        engine: await runtime.createEngine(),
      });
      return outcome as unknown as Json;
    },
  );
}

/** Every trigger's payload schema is known to Inngest-side validation in parseJobEvent. */
export const KNOWN_TRIGGERS = Object.keys(JOB_EVENT_SCHEMAS) as JobEventName[];
