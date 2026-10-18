import { isAppError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";

import type { ProgressReporter } from "./driver";

/**
 * The failure record of the driver layer (ARCHITECTURE.md section 7.5): both drivers write exactly
 * one `error` job event per failed job, `{ step, attempt, message }` (API.md section 5.2), before they
 * call the definition's onFailure, which never writes it.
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

/** The message of any thrown value, cut for job events and ErrorInfo. */
export function jobErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, JOB_ERROR_MESSAGE_MAX_CHARS);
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
