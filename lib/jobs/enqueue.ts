import type { ErrorInfo } from "@/lib/engine/schemas/common";
import { JobEnqueueError } from "@/lib/utils/errors";
import { createLogger } from "@/lib/utils/logger";

import { getJobDriver, type JobEvent } from "./driver";

const log = createLogger("jobs");

/**
 * Enqueue after the commit (ARCHITECTURE §12). On failure the new aggregate is marked failed by
 * `onFailure` and the caller gets 503 `job_enqueue_failed`; a failing `onFailure` is logged, never
 * allowed to replace the enqueue error.
 */
export async function enqueueOrFail(
  events: JobEvent | readonly JobEvent[],
  onFailure: (error: unknown) => Promise<void>,
): Promise<void> {
  try {
    await getJobDriver().enqueue(events);
  } catch (error) {
    log.error("jobs.enqueue_failed", { err: error });
    await onFailure(error).catch((markError: unknown) =>
      log.error("jobs.enqueue_failure_not_recorded", { err: markError }),
    );
    throw new JobEnqueueError(undefined, { cause: error });
  }
}

/** ErrorInfo (DM §5) written when an enqueue fails. */
export function enqueueFailure(message: string, now: Date = new Date()): ErrorInfo {
  return { code: "job_enqueue_failed", message, at: now.toISOString() };
}
