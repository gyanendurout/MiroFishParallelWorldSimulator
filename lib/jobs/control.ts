// lib/jobs/control.ts — cancel and resume of a run group with their job side effects (G7 ruling, API §6.4)
import type { DbOrTx } from "@/lib/db/repositories";
import { cancelRunGroup, resumeRunGroup, type EngineContext } from "@/lib/engine";

import type { JobDriver } from "./driver";
import { dispatchQueuedRuns } from "./dispatch";

type ControlDeps = {
  readonly ctx: EngineContext;
  readonly driver: JobDriver;
  readonly db?: DbOrTx;
};

/**
 * Optimistic cancel (API R17): the engine's transaction first, then a `run/cancel.requested` for every replica that may have
 * an execution to stop (Inngest `cancelOn`; the database flag and the dispatch fence stay the source of truth), then the
 * dispatcher for the freed slots.
 */
export async function cancelGroupJobs(
  deps: ControlDeps,
  runGroupId: string,
): Promise<Awaited<ReturnType<typeof cancelRunGroup>>> {
  const result = await cancelRunGroup(deps.ctx, runGroupId);
  const runs = new Map((await deps.ctx.repos.runs.listByGroup(runGroupId)).map((r) => [r.id, r.dispatchCount]));
  for (const runId of result.signalRunIds) await deps.driver.requestCancel({ runGroupId, runId, dispatchCount: runs.get(runId) ?? 0 });
  await dispatchQueuedRuns(deps.driver, deps.db ? { db: deps.db } : {});
  return result;
}

/** Resume (API R18): failed or cancelled replicas back to queued, then the dispatcher (a new dispatch count fences old jobs). */
export async function resumeGroupJobs(
  deps: ControlDeps,
  runGroupId: string,
): Promise<Awaited<ReturnType<typeof resumeRunGroup>>> {
  const result = await resumeRunGroup(deps.ctx, runGroupId);
  await dispatchQueuedRuns(deps.driver, deps.db ? { db: deps.db } : {});
  return result;
}
