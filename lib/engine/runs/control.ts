import type { Repositories } from "@/lib/db/repositories";
import type { RunStatus } from "@/lib/engine/schemas";
import { InvalidStateError } from "@/lib/utils/errors";

import { isMockMode, type EngineContext } from "../context";
import { must } from "../guards";
import { recomputeGroupStatusTx } from "./group-status";

const UNFINISHED: ReadonlySet<RunStatus> = new Set(["queued", "running"]);
const RESUMABLE: ReadonlySet<RunStatus> = new Set(["failed", "cancelled"]);

/**
 * Applies one replica's transition. A concurrent finalize, failure, cancel or resume can move the replica between the unlocked list
 * read and the locked transition; the locked check then refuses with InvalidStateError and that replica is skipped (false), so
 * one lost race never aborts the other replicas' changes.
 */
async function applyIfStill(tx: Repositories, runId: string, allowed: ReadonlySet<RunStatus>, write: () => Promise<void>): Promise<boolean> {
  try {
    await write();
    return true;
  } catch (err) {
    if (!(err instanceof InvalidStateError)) throw err;
    const current = must(await tx.runs.findById(runId), "Run");
    if (allowed.has(current.status)) throw err; // refused for another reason
    return false;
  }
}

/**
 * Facade (API R17, ARCHITECTURE §6.4): optimistic cancel in one transaction — queued and running replicas become cancelled
 * (cancel_requested set, a run.status event each) and the group status is recomputed. signalRunIds may have an execution to
 * stop (the Inngest cancelOn event); the caller dispatches queued runs afterwards (Lane B hand-off).
 */
export async function cancelRunGroup(ctx: EngineContext, runGroupId: string): Promise<{ readonly status: RunStatus; readonly cancelledRunIds: readonly string[]; readonly signalRunIds: readonly string[] }> {
  return ctx.repos.transaction(async (tx) => {
    must(await tx.runGroups.findById(runGroupId), "Run group");
    const now = ctx.clock.now();
    const open = (await tx.runs.listByGroup(runGroupId)).filter((r) => UNFINISHED.has(r.status));
    const done: typeof open = [];
    for (const r of open) {
      const applied = await applyIfStill(tx, r.id, UNFINISHED, async () => {
        await tx.runs.mergeProgress(r.id, { phase: "cancelled", etaSeconds: null, message: "Cancelled" }, now);
        await tx.runs.transition(r.id, "cancelled", { cancelRequested: true, completedAt: now });
      });
      if (applied) done.push(r);
    }
    const group = await recomputeGroupStatusTx(tx, { runGroupId, now, isMock: isMockMode(ctx) });
    return { status: group.status, cancelledRunIds: done.map((r) => r.id), signalRunIds: done.filter((r) => r.status === "running" || r.dispatchedAt !== null).map((r) => r.id) };
  });
}

/** Facade (API R18): failed or cancelled replicas back to queued, keeping current_round (FR-RUN-15); the caller dispatches. */
export async function resumeRunGroup(ctx: EngineContext, runGroupId: string): Promise<{ readonly status: RunStatus; readonly resumedRunIds: readonly string[] }> {
  return ctx.repos.transaction(async (tx) => {
    must(await tx.runGroups.findById(runGroupId), "Run group");
    const now = ctx.clock.now();
    const resumable = (await tx.runs.listByGroup(runGroupId)).filter((r) => RESUMABLE.has(r.status));
    const done: typeof resumable = [];
    for (const r of resumable) {
      const applied = await applyIfStill(tx, r.id, RESUMABLE, async () => {
        await tx.runs.transition(r.id, "queued", { cancelRequested: false, error: null, dispatchedAt: null, partialReason: null });
        await tx.runs.updateState(r.id, { completedAt: null });
        await tx.runs.mergeProgress(r.id, { phase: "queued", etaSeconds: null, message: `Queued to resume after round ${r.currentRound}` }, now);
      });
      if (applied) done.push(r);
    }
    const group = await recomputeGroupStatusTx(tx, { runGroupId, now, isMock: isMockMode(ctx) });
    return { status: group.status, resumedRunIds: done.map((r) => r.id) };
  });
}
