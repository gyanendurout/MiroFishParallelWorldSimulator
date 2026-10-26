import { getEnv } from "@/lib/config/env";
import { getDb } from "@/lib/db/client";
import { createRepositories, type DbOrTx } from "@/lib/db/repositories";

import type { JobDriver } from "./driver";
import { eventIds, jobEvent } from "./events";

export interface DispatchOptions {
  /** Defaults to the process-wide database. */
  readonly db?: DbOrTx;
  /** Defaults to MAX_CONCURRENT_RUNS. */
  readonly maxConcurrentRuns?: number;
}

/**
 * The concurrent-run gate (API.md section 6.4): at most `maxConcurrentRuns` replicas running or
 * dispatched, the rest wait `queued`, FIFO. Runs in step `dispatch` of start-run-group, after every
 * terminal replica transition and on resume, under both drivers. Returns the newly dispatched ids.
 *
 * Every call also re-announces replicas that are dispatched but not started, with the same
 * deterministic event id, so a send that failed after the claim committed is healed by the next
 * dispatch (Inngest and the inline driver drop duplicates by id).
 */
export async function dispatchQueuedRuns(
  driver: JobDriver,
  options: DispatchOptions = {},
): Promise<readonly string[]> {
  const repos = createRepositories(options.db ?? (await getDb()));
  const max = options.maxConcurrentRuns ?? getEnv().MAX_CONCURRENT_RUNS;
  const claimed = await repos.runs.claimDispatchSlots(max);
  const waiting = await repos.runs.listDispatchedQueued();
  const events = waiting.map((run) =>
    jobEvent(
      "run/replica.requested",
      {
        runGroupId: run.runGroupId,
        runId: run.id,
        resume: run.dispatchCount > 1,
        dispatchCount: run.dispatchCount,
      },
      eventIds.runReplica(run.id, run.dispatchCount),
    ),
  );
  if (events.length > 0) await driver.enqueue(events);
  return claimed.map((run) => run.id);
}
