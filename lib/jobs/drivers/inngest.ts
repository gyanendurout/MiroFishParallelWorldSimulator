import {
  NonRetriableError,
  RetryAfterError,
  StepError,
  type Inngest,
  type InngestFunction,
} from "inngest";
import { z, ZodError } from "zod";

import {
  UpstreamAiError,
  isAppError,
  type AppError,
  type UpstreamAiDetails,
} from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";

import type {
  Json,
  JobDefinition,
  JobDriver,
  JobEvent,
  JobEventMap,
  JobEventName,
  JobRuntime,
  JobSubject,
  ProgressReporter,
  StepContext,
} from "../driver";
import { JOB_EVENT_SCHEMAS, eventIds, parseJobEvent, tryParseJobEvent } from "../events";
import { jobErrorInfo, jobErrorMessage, writeJobFailure } from "../failure";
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
/** The longest wait a provider's retry-after can impose on a step retry. */
export const MAX_PROVIDER_RETRY_AFTER_S = 300;
const MS_PER_SECOND = 1_000;

/** The wait an unavailable AI provider asked for, in whole seconds (rounded up, at most 300). */
function providerRetryAfterSeconds(error: AppError): number | null {
  if (!(error instanceof UpstreamAiError)) return null;
  const details = error.details as UpstreamAiDetails;
  const waitMs = details.reason === "provider_unavailable" ? details.retryAfterMs : undefined;
  if (waitMs === undefined || !(waitMs > 0)) return null;
  return Math.min(Math.ceil(waitMs / MS_PER_SECOND), MAX_PROVIDER_RETRY_AFTER_S);
}

/**
 * Non-retryable app errors stop Inngest's retries; 429 limits and an unavailable AI provider that
 * sent retry-after wait before the retry (ARCHITECTURE.md 7.5).
 */
export function toInngestError(error: unknown): unknown {
  if (error instanceof ZodError)
    return new NonRetriableError("Invalid job input.", { cause: error });
  if (!isAppError(error)) return error;
  if (error.status === 429)
    return new RetryAfterError(error.message, THROTTLED_RETRY_AFTER_MS, { cause: error });
  const waitSeconds = providerRetryAfterSeconds(error);
  if (waitSeconds !== null)
    return new RetryAfterError(error.message, waitSeconds * MS_PER_SECOND, { cause: error });
  return error.retryable ? error : new NonRetriableError(error.message, { cause: error });
}

/**
 * Inngest serialises only an error's name, message, stack, code and cause, so a final failure carries
 * the failed step and its attempt to the failure handler as its `cause` (the "mark").
 */
const FailureMarkSchema = z.object({
  step: z.string().nullable(),
  attempt: z.int().min(1).nullable(),
  code: z.string(),
});
export type FailureMark = z.infer<typeof FailureMarkSchema>;

/** The adapter's mark on an error (or on the copy Inngest rebuilt); null for Inngest's own failures. */
export function failureMarkOf(error: unknown): FailureMark | null {
  const parsed = FailureMarkSchema.safeParse(error instanceof Error ? error.cause : undefined);
  return parsed.success ? parsed.data : null;
}

/** One execution's attempt: Inngest's zero-based `attempt` and the attempts it allows. */
interface Attempt {
  readonly index: number;
  readonly max: number;
}

/** Inngest stops after a NonRetriableError or on the last allowed attempt. */
const isFinal = (mapped: unknown, attempt: Attempt): boolean =>
  mapped instanceof NonRetriableError || attempt.index + 1 >= attempt.max;

/**
 * A final failure as thrown to Inngest: non-retriable, with the mark as its cause. Retried failures
 * are thrown unchanged instead, so a RetryAfterError keeps its delay.
 */
const finalFailure = (mapped: unknown, mark: FailureMark): NonRetriableError =>
  new NonRetriableError(mapped instanceof Error ? mapped.message : String(mapped), { cause: mark });

type Limit = { limit: number; key?: string };
/** Inngest takes one constraint or a pair (at most two per function). */
const concurrencyOf = (list: readonly Limit[]): Limit | [Limit, Limit] | undefined => {
  const [first, second] = list;
  if (!first) return undefined;
  return second ? [{ ...first }, { ...second }] : { ...first };
};

type InngestStep = Parameters<Parameters<Inngest["createFunction"]>[1]>[0]["step"];

/**
 * A failed attempt of step `name`, as the error to throw. When Inngest will run the step again it
 * warns `step.retry` (`{ attempt, error }`: the attempt about to run and this failure's message).
 */
async function failedAttempt(
  name: string,
  error: unknown,
  attempt: Attempt,
  progress: ProgressReporter,
): Promise<unknown> {
  const mapped = toInngestError(error);
  if (isFinal(mapped, attempt)) {
    const code = jobErrorInfo(error).code;
    return finalFailure(mapped, { step: name, attempt: attempt.index + 1, code });
  }
  await progress.log("warn", "step.retry", `Retrying step ${name}`, {
    attempt: attempt.index + 2,
    error: jobErrorMessage(error),
  });
  return mapped;
}

function stepContext(step: InngestStep, progress: ProgressReporter, attempt: Attempt): StepContext {
  const runStep: StepContext["runStep"] = async (name, fn) =>
    (await step.run(name, () =>
      runInStep(name, async () => {
        await progress.log("debug", "step.started", `Step ${name} started`);
        const started = performance.now();
        try {
          const output = await fn();
          await progress.log("info", "step.completed", `Step ${name} completed`, {
            ms: Math.round(performance.now() - started),
          });
          return output;
        } catch (error) {
          throw await failedAttempt(name, error, attempt, progress);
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

/**
 * The error a failed execution rethrows. A step out of attempts surfaces as Inngest's StepError: it
 * stays final and keeps the step's id. Anything else is mapped (an invalid payload's ZodError becomes
 * NonRetriableError) and, once final, marked with this execution's attempt and no step.
 */
function failedExecution(error: unknown, attempt: Attempt): unknown {
  if (error instanceof StepError) {
    const inner = failureMarkOf(error);
    const mark = {
      step: error.stepId,
      attempt: inner?.attempt ?? null,
      code: inner?.code ?? error.name,
    };
    return new NonRetriableError(error.message, { cause: mark });
  }
  const mapped = toInngestError(error);
  if (!isFinal(mapped, attempt)) return mapped;
  const code = jobErrorInfo(error).code;
  return finalFailure(mapped, { step: null, attempt: attempt.index + 1, code });
}

/** A failed run as Inngest's failure handler receives it (`inngest/function.failed`). */
export interface FailedRun {
  readonly event: { readonly id?: string; readonly data?: unknown };
  readonly error: Error;
  readonly runId: string;
}

/** An invalid payload's subject, when it still names one by UUID (the error event needs real ids). */
function rawSubject<N extends JobEventName, E>(
  definition: JobDefinition<N, E>,
  data: unknown,
): JobSubject | null {
  if (data === null || typeof data !== "object") return null;
  try {
    const subject = definition.subject(data as JobEventMap[N]);
    return z.uuid().safeParse(subject.id).success ? subject : null;
  } catch {
    // subject() could not read the payload, so there is no subject to log to; the caller logs it.
    return null;
  }
}

/**
 * Inngest's failure path (ARCHITECTURE.md section 7.5): the job's single `error` event, then the
 * definition's onFailure. An invalid payload never throws here: it is logged with the ids it has, and
 * its error event is written only when the payload still names a subject.
 */
export async function recordInngestFailure<N extends JobEventName, E>(
  definition: JobDefinition<N, E>,
  runtime: Pick<JobRuntime<E>, "createEngine" | "createProgress">,
  run: FailedRun,
): Promise<void> {
  const mark = failureMarkOf(run.error);
  const info = { code: mark?.code ?? run.error.name, message: jobErrorMessage(run.error) };
  const parsed = tryParseJobEvent(definition.trigger, { id: run.event.id, data: run.event.data });
  const subject = parsed ? definition.subject(parsed.data) : rawSubject(definition, run.event.data);
  const failure = {
    step: mark?.step ?? null,
    attempt: mark?.attempt ?? null,
    message: info.message,
  };
  if (subject) await writeJobFailure(() => runtime.createProgress(subject), failure, definition.id);
  if (!parsed) {
    logger.error("inngest: a job with an invalid payload failed", {
      job: definition.id,
      eventId: run.event.id ?? null,
      runId: run.runId,
      subject: subject?.id ?? null,
    });
    return;
  }
  await definition.onFailure({ event: parsed, error: info, engine: await runtime.createEngine() });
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
        const run = { event: event.data.event, error, runId: event.data.run_id };
        await recordInngestFailure(definition, runtime, run);
      },
    },
    async ({ event, step, attempt, maxAttempts }) => {
      const current = { index: attempt, max: maxAttempts ?? definition.retries + 1 };
      try {
        const parsed = parseJobEvent(definition.trigger, event);
        const progress = runtime.createProgress(definition.subject(parsed.data));
        const outcome = await definition.handler({
          event: parsed,
          step: stepContext(step, progress, current),
          progress,
          engine: await runtime.createEngine(),
        });
        return outcome as unknown as Json;
      } catch (error) {
        throw failedExecution(error, current);
      }
    },
  );
}

/** Every trigger's payload schema is known to Inngest-side validation in parseJobEvent. */
export const KNOWN_TRIGGERS = Object.keys(JOB_EVENT_SCHEMAS) as JobEventName[];
