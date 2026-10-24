import type { RunStatus } from "@/lib/engine/schemas";

import { isMockMode, type EngineContext } from "../context";
import { must } from "../guards";
import { recomputeGroupStatusTx } from "./group-status";

const UNFINISHED: ReadonlySet<RunStatus> = new Set(["queued", "running"]);
const RESUMABLE: ReadonlySet<RunStatus> = new Set(["failed", "cancelled"]);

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
    for (const r of open) {
      await tx.runs.mergeProgress(r.id, { phase: "cancelled", etaSeconds: null, message: "Cancelled" }, now);
      await tx.runs.transition(r.id, "cancelled", { cancelRequested: true, completedAt: now });
    }
    const group = await recomputeGroupStatusTx(tx, { runGroupId, now, isMock: isMockMode(ctx) });
    return { status: group.status, cancelledRunIds: open.map((r) => r.id), signalRunIds: open.filter((r) => r.status === "running" || r.dispatchedAt !== null).map((r) => r.id) };
  });
}

/** Facade (API R18): failed or cancelled replicas back to queued, keeping current_round (FR-RUN-15); the caller dispatches. */
export async function resumeRunGroup(ctx: EngineContext, runGroupId: string): Promise<{ readonly status: RunStatus; readonly resumedRunIds: readonly string[] }> {
  return ctx.repos.transaction(async (tx) => {
    must(await tx.runGroups.findById(runGroupId), "Run group");
    const now = ctx.clock.now();
    const resumable = (await tx.runs.listByGroup(runGroupId)).filter((r) => RESUMABLE.has(r.status));
    for (const r of resumable) {
      await tx.runs.transition(r.id, "queued", { cancelRequested: false, error: null, dispatchedAt: null, partialReason: null });
      await tx.runs.updateState(r.id, { completedAt: null });
      await tx.runs.mergeProgress(r.id, { phase: "queued", etaSeconds: null, message: `Queued to resume after round ${r.currentRound}` }, now);
    }
    const group = await recomputeGroupStatusTx(tx, { runGroupId, now, isMock: isMockMode(ctx) });
    return { status: group.status, resumedRunIds: resumable.map((r) => r.id) };
  });
}
