import type { Repositories, RunRecord } from "@/lib/db/repositories";
import type { RunStatus } from "@/lib/engine/schemas";
import { InvalidStateError } from "@/lib/utils/errors";

import { isMockMode, stepResult, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import { runDigest } from "./digest";
import { supersededInTx, type DispatchFence, type StopReason } from "./gates";
import { recomputeGroupStatusTx } from "./group-status";

const TERMINAL: ReadonlySet<RunStatus> = new Set(["completed", "completed_partial", "failed", "cancelled"]);

/** Runs a terminal transition; if a concurrent cancel or failure already made the run terminal (the locked check refuses), that outcome stands. */
async function guardedTransition(tx: Repositories, runId: string, write: () => Promise<void>): Promise<void> {
  try {
    await write();
  } catch (err) {
    if (!(err instanceof InvalidStateError)) throw err;
    const current = must(await tx.runs.findById(runId), "Run");
    if (!TERMINAL.has(current.status)) throw err;
  }
}

/** A retried finalize (the first result was lost after its commit) must still hand the group's queued auto-report to the job's follow-up. */
async function pendingAutoReportId(ctx: EngineContext, run: Pick<RunRecord, "status" | "scenarioId" | "runGroupId">): Promise<string | null> {
  if (run.status !== "completed" && run.status !== "completed_partial") return null;
  const reports = await ctx.repos.reports.listByScenario(run.scenarioId);
  return reports.find((r) => r.runGroupId === run.runGroupId && r.status === "queued")?.id ?? null;
}

/**
 * Step finalize (ARCHITECTURE §7.4): completed or completed_partial with the digest, then the group status and its auto-report,
 * in one transaction. Progress is merged before the terminal transition (mergeProgress is a no-op once terminal). The job's
 * follow-up event (D55: the auto-report, then a dispatch request named after `dispatchCount`) goes out after this step.
 */
type FinalizeSummary = { status: RunStatus; digest: string | null; reportId: string | null; dispatchCount: number; fenced: boolean };

/** A job of an earlier dispatch: nothing is written, and its job sends no follow-ups (review I1). */
const fencedResult = (run: RunRecord, dispatchCount: number) => stepResult<FinalizeSummary>({ status: run.status, digest: run.digest, reportId: null, dispatchCount, fenced: true });

export const finalizeRunStep: EngineStep<{ runId: string; stop: StopReason | null } & DispatchFence, FinalizeSummary> = async (ctx, { runId, stop, dispatchCount }) => {
  const run = must(await ctx.repos.runs.findById(runId), "Run");
  if (dispatchCount !== undefined && run.dispatchCount !== dispatchCount) return fencedResult(run, dispatchCount);
  if (run.status !== "running" || stop === "cancelled") return stepResult({ status: run.status, digest: run.digest, reportId: await pendingAutoReportId(ctx, run), dispatchCount: run.dispatchCount, fenced: false });
  const now = ctx.clock.now();
  const settled = (await ctx.repos.runRounds.listRange(runId)).filter((r) => r.status === "settled").map((r) => r.round);
  const status: RunStatus = stop === null ? "completed" : "completed_partial";
  const digest = await runDigest(ctx, runId);
  const group = await ctx.repos.transaction(async (tx) => {
    if (await supersededInTx(tx, runId, dispatchCount)) return null; // the fence on the locked row (review C1)
    // A cancel that committed after the read above wins: the locked transition refuses completed from cancelled, and nothing is written.
    await guardedTransition(tx, runId, async () => {
      await tx.runs.mergeProgress(runId, { phase: "done", etaSeconds: null, message: status === "completed" ? "Completed" : `Stopped early: ${stop ?? ""}` }, now);
      await tx.runs.transition(runId, status, { partialReason: stop, completedAt: now, digest, currentRound: Math.max(0, ...settled) });
    });
    return recomputeGroupStatusTx(tx, { runGroupId: run.runGroupId, now, isMock: isMockMode(ctx) });
  });
  const final = must(await ctx.repos.runs.findById(runId), "Run"); // the stored outcome, which a concurrent cancel may have decided
  if (group === null) return fencedResult(final, run.dispatchCount);
  return stepResult({ status: final.status, digest: final.digest, reportId: group.reportId, dispatchCount: run.dispatchCount, fenced: false });
};

/**
 * onFailure of run-simulation (API §6.2): failed with ErrorInfo unless already terminal, then the group status. The driver writes
 * the `error` event (Lane B ruling); the job sends the same follow-ups as after finalize (D55).
 */
export async function failRun(ctx: EngineContext, input: { readonly runId: string; readonly error: { readonly code: string; readonly message: string } } & DispatchFence): Promise<{ readonly reportId: string | null; readonly dispatchCount: number; readonly fenced: boolean }> {
  const run = must(await ctx.repos.runs.findById(input.runId), "Run");
  // The fence: an old dispatch's failure never fails the replica a newer dispatch is running (its follow-up keeps its own id).
  if (input.dispatchCount !== undefined && run.dispatchCount !== input.dispatchCount) return { reportId: null, dispatchCount: input.dispatchCount, fenced: true };
  const now = ctx.clock.now();
  const group = await ctx.repos.transaction(async (tx) => {
    if (await supersededInTx(tx, run.id, input.dispatchCount)) return null; // the fence on the locked row (review C1)
    const current = must(await tx.runs.findById(run.id), "Run"); // re-read inside the transaction
    if (!TERMINAL.has(current.status)) {
      await guardedTransition(tx, run.id, async () => {
        // The state machine has no queued -> failed: a run that died in init passes through running (startedAt stays unset).
        if (current.status === "queued") await tx.runs.transition(run.id, "running", {});
        await tx.runs.mergeProgress(run.id, { phase: "failed", etaSeconds: null, message: input.error.message.slice(0, 200) }, now);
        await tx.runs.transition(run.id, "failed", { error: { code: input.error.code, message: input.error.message, at: now.toISOString() }, completedAt: now });
      });
    }
    return recomputeGroupStatusTx(tx, { runGroupId: run.runGroupId, now, isMock: isMockMode(ctx) });
  });
  if (group === null) return { reportId: null, dispatchCount: input.dispatchCount ?? run.dispatchCount, fenced: true };
  return { reportId: group.reportId, dispatchCount: run.dispatchCount, fenced: false };
}
