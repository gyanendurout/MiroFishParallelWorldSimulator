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
import {
  INVALID_JOB_INPUT_MESSAGE,
  JOB_FAILED_MESSAGE,
  cutJobMessage,
  jobErrorInfo,
  jobErrorMessage,
  logJobFailure,
  loggableError,
  writeJobFailure,
} from "../failure";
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
    readonly dispatchCount?: number;
  }): Promise<void> {
    await this.client.send({
      id: eventIds.runCancel(target.runId, target.dispatchCount),
      name: "run/cancel.requested",
      data: { runGroupId: target.runGroupId, runId: target.runId },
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
    return new NonRetriableError(INVALID_JOB_INPUT_MESSAGE, { cause: loggableError(error) });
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
 * the failed step and its attempt to the failure handler as its `cause` (the "mark"); the mark's own
 * `cause` is the original error, as `loggableError` reduces it, for the failure handler's log line.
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
 * A final failure as thrown to Inngest: non-retriable, its message the one users may see (M9), and
 * the mark, holding the original error, as its cause. Retried failures are thrown unchanged
 * instead, so a RetryAfterError keeps its delay.
 */
const finalFailure = (message: string, mark: FailureMark, original: unknown): NonRetriableError =>
  new NonRetriableError(message, { cause: { ...mark, cause: loggableError(original) } });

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
    const mark = { step: name, attempt: attempt.index + 1, code: jobErrorInfo(error).code };
    return finalFailure(jobErrorMessage(error), mark, error);
  }
  // Users see the sanitised message; the server log keeps the original (attempt = the one that failed).
  logger.warn("job step retry", {
    step: name,
    attempt: attempt.index + 1,
    err: loggableError(error),
  });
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
 * A step out of attempts, as Inngest's StepError: final, keeping the step's id and what the stored
 * error's mark says (attempt, code, original). A stored error without a mark is not the adapter's,
 * so its message is not shown to users.
 */
function exhaustedStep(error: StepError): NonRetriableError {
  const inner = failureMarkOf(error);
  const mark = {
    step: error.stepId,
    attempt: inner?.attempt ?? null,
    code: inner?.code ?? error.name,
  };
  const stored: unknown = error.cause;
  const original =
    inner && typeof stored === "object" && stored !== null && "cause" in stored
      ? stored.cause
      : error;
  return finalFailure(inner ? error.message : JOB_FAILED_MESSAGE, mark, original);
}

/**
 * The error a failed execution rethrows. A step out of attempts surfaces as Inngest's StepError and
 * stays final. Anything else is mapped (an invalid payload's ZodError becomes NonRetriableError)
 * and, once final, marked with this execution's attempt and no step.
 */
function failedExecution(error: unknown, attempt: Attempt): unknown {
  if (error instanceof StepError) return exhaustedStep(error);
  const mapped = toInngestError(error);
  if (!isFinal(mapped, attempt)) return mapped;
  const mark = { step: null, attempt: attempt.index + 1, code: jobErrorInfo(error).code };
  return finalFailure(jobErrorMessage(error), mark, error);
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

/** Inngest's step tool in the failure handler: a step that completed is not run again on re-entry. */
export interface FailureSteps {
  run(id: string, fn: () => Promise<null>): Promise<unknown>;
}

/**
 * Inngest's failure path (ARCHITECTURE.md section 7.5), idempotent: step `error-event` logs the
 * original error once and writes the job's single `error` event, then step `on-failure` runs the
 * definition's onFailure; a handler re-run after onFailure threw skips the completed first step. An
 * invalid payload never throws here: it is logged with the ids it has, and its error event is
 * written only when the payload still names a subject.
 */
export async function recordInngestFailure<N extends JobEventName, E>(
  definition: JobDefinition<N, E>,
  runtime: Pick<JobRuntime<E>, "createEngine" | "createProgress">,
  run: FailedRun,
  step: FailureSteps,
): Promise<void> {
  const mark = failureMarkOf(run.error);
  // A marked error carries the message users may see; a failure of Inngest's own gets the generic one.
  const message = mark ? cutJobMessage(run.error.message) : JOB_FAILED_MESSAGE;
  const info = { code: mark?.code ?? run.error.name, message };
  const parsed = tryParseJobEvent(definition.trigger, { id: run.event.id, data: run.event.data });
  const subject = parsed ? definition.subject(parsed.data) : rawSubject(definition, run.event.data);
  const failure = { step: mark?.step ?? null, attempt: mark?.attempt ?? null, message };
  const invalid = parsed ? {} : { invalidPayload: true, subject: subject?.id ?? null };
  await step.run("error-event", async () => {
    const where = { job: definition.id, eventId: run.event.id ?? null, runId: run.runId };
    logJobFailure({
      ...where,
      step: failure.step,
      attempt: failure.attempt,
      err: run.error,
      ...invalid,
    });
    if (subject)
      await writeJobFailure(() => runtime.createProgress(subject), failure, definition.id);
    return null;
  });
  if (!parsed) return;
  await step.run("on-failure", async () => {
    await definition.onFailure({
      event: parsed,
      error: info,
      engine: await runtime.createEngine(),
    });
    return null;
  });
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
      onFailure: async ({ event, error, step }) => {
        const run = { event: event.data.event, error, runId: event.data.run_id };
        await recordInngestFailure(definition, runtime, run, step);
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
