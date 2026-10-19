import { ZodError } from "zod";

import { isAppError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";

import type { ProgressReporter } from "./driver";

/**
 * The failure record of the driver layer (ARCHITECTURE.md section 7.5): both drivers write exactly
 * one `error` job event per failed job, `{ step, attempt, message }` (API.md section 5.2), before they
 * call the definition's onFailure, which never writes it; and both log the original error once.
 */
export interface JobFailure {
  /** The step that failed; null when the job failed outside a step or the driver cannot tell. */
  readonly step: string | null;
  /** 1-based attempt of the failing step (or execution); null when the driver cannot tell. */
  readonly attempt: number | null;
  readonly message: string;
}

/** ErrorInfo.message holds at most 500 characters (DATA_MODEL.md section 5); job events cut alike. */
export const JOB_ERROR_MESSAGE_MAX_CHARS = 500;

/** What users see for a failure that is not an AppError, whose message may hold internals (M9). */
export const JOB_FAILED_MESSAGE =
  "The job failed unexpectedly. Try again; if it keeps failing, check the server logs.";
/** What users see for an event payload (or other job input) that failed its schema. */
export const INVALID_JOB_INPUT_MESSAGE = "Invalid job input.";

/** At most 500 characters, counted in code points as Zod counts, and never half a surrogate pair. */
export function cutJobMessage(message: string): string {
  if (message.length <= JOB_ERROR_MESSAGE_MAX_CHARS) return message;
  const head = message.slice(0, 2 * JOB_ERROR_MESSAGE_MAX_CHARS);
  return Array.from(head).slice(0, JOB_ERROR_MESSAGE_MAX_CHARS).join("");
}

/**
 * The message users see in the `error` and `step.retry` job events and in ErrorInfo: an AppError's
 * own message (safe to show, CONVENTIONS.md section 4.4), else a generic one. The original is logged.
 */
export function jobErrorMessage(error: unknown): string {
  if (isAppError(error)) return cutJobMessage(error.message);
  if (error instanceof ZodError) return INVALID_JOB_INPUT_MESSAGE;
  return JOB_FAILED_MESSAGE;
}

/** `{ code, message }` for JobDefinition.onFailure: the AppError code, else the error's name. */
export function jobErrorInfo(error: unknown): { code: string; message: string } {
  const code = isAppError(error) ? error.code : error instanceof Error ? error.name : "INTERNAL";
  return { code, message: jobErrorMessage(error) };
}

/** Writes the job's single `error` event; a failed write is logged so the failure path goes on. */
export async function writeJobFailure(
  progress: () => ProgressReporter,
  failure: JobFailure,
  job: string,
): Promise<void> {
  try {
    await progress().log("error", "error", "The job failed.", {
      step: failure.step,
      attempt: failure.attempt,
      message: failure.message,
    });
  } catch (error) {
    logger.error("job driver: could not write the error event", { job, err: error });
  }
}

/** Causes deeper than this are not followed (the logger cuts deeper nesting anyway). */
const MAX_CAUSE_DEPTH = 6;

const issuePath = (path: readonly PropertyKey[]): string =>
  path.length === 0 ? "(root)" : path.map(String).join(".");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * A thrown value as log fields: an error's name, message, code, stack and cause chain, with every Zod
 * error reduced to its issue paths (never issue messages or input values). Plain objects on the chain
 * (the Inngest failure mark, serialised errors) keep their fields and have their `cause` followed.
 */
export function loggableError(error: unknown, depth = 0): unknown {
  if (error instanceof ZodError)
    return { name: "ZodError", issues: error.issues.map((issue) => issuePath(issue.path)) };
  if (depth >= MAX_CAUSE_DEPTH || !(error instanceof Error || isRecord(error))) return error;
  const cause = error.cause === undefined ? {} : { cause: loggableError(error.cause, depth + 1) };
  if (!(error instanceof Error)) return { ...error, ...cause };
  const code = "code" in error && typeof error.code === "string" ? { code: error.code } : {};
  const stack = error.stack ? { stack: error.stack } : {};
  return { name: error.name, message: error.message, ...code, ...stack, ...cause };
}

/** Where a job failed and with what: the fields of its one "job failed" log line. */
export interface JobFailureLog {
  readonly job: string;
  readonly eventId: string | null;
  readonly step: string | null;
  readonly attempt: number | null;
  readonly err: unknown;
  readonly [field: string]: unknown;
}

/** The original error of a failed job, logged once per failed job by the driver layer (I6). */
export function logJobFailure(fields: JobFailureLog): void {
  logger.error("job failed", { ...fields, err: loggableError(fields.err) });
}
