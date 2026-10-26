import { describe, expect, it } from "vitest";

import { roundBatchStep } from "@/lib/engine/rounds/batch";
import { roundEventsStep } from "@/lib/engine/rounds/events";
import { roundSettleStep } from "@/lib/engine/rounds/settle";
import { cancelRunGroup, resumeRunGroup } from "@/lib/engine/runs/control";
import { failRun } from "@/lib/engine/runs/finalize";
import { initRunStep } from "@/lib/engine/runs/init";

import { replicaSetup } from "../helpers/canonical";
import { completeReplica } from "../helpers/run-replica";
import { createTestEngine } from "../helpers/test-context";

async function uninterruptedDigest(): Promise<string> {
  const t = await createTestEngine();
  const { runId } = await replicaSetup(t.ctx);
  await completeReplica(t.ctx, runId);
  const digest = (await t.ctx.repos.runs.findById(runId))?.digest ?? "";
  await t.close();
  return digest;
}

// Two full replicas per test (~105 s under load): the 120 s default leaves no headroom (G9 brief).
describe("resume and cancel (FR-RUN-14, FR-RUN-15; ENGINE §21.2 invariant 7)", { timeout: 240_000 }, () => {
  it("resumes a failed replica after round 2 without recomputing settled rounds and reaches the same digest", async () => {
    const expected = await uninterruptedDigest();
    const t = await createTestEngine();
    const { runId, groupId } = await replicaSetup(t.ctx);
    await expect(completeReplica(t.ctx, runId, { failBefore: "round-03-events" })).rejects.toThrow("injected failure");
    await failRun(t.ctx, { runId, error: { code: "INTERNAL", message: "worker died" } });
    const settledBefore = (await t.ctx.repos.runRounds.listRange(runId)).map((r) => r.settledAt?.getTime() ?? null);
    expect(await resumeRunGroup(t.ctx, groupId)).toEqual({ status: "queued", resumedRunIds: [runId] });
    expect(await t.ctx.repos.runs.findById(runId)).toMatchObject({ status: "queued", error: null, dispatchedAt: null, completedAt: null, currentRound: 2 });
    const done = await completeReplica(t.ctx, runId);
    expect(done.steps[1]).toBe("round-03-events");
    expect((await t.ctx.repos.runRounds.listRange(runId)).slice(0, 3).map((r) => r.settledAt?.getTime() ?? null)).toEqual(settledBefore.slice(0, 3));
    expect((await t.ctx.repos.runs.findById(runId))?.digest).toBe(expected);
    await t.close();
  });

  it("cancels optimistically during round 2, starts no further calls, and resume reaches the same digest", async () => {
    const expected = await uninterruptedDigest();
    const t = await createTestEngine();
    const { runId, groupId } = await replicaSetup(t.ctx);
    await initRunStep(t.ctx, { runId });
    const r1 = await roundEventsStep(t.ctx, { runId, round: 1 });
    for (let b = 1; b <= r1.summary.batches; b++) await roundBatchStep(t.ctx, { runId, round: 1, batch: b });
    await roundSettleStep(t.ctx, { runId, round: 1 });
    await roundEventsStep(t.ctx, { runId, round: 2 });
    expect(await cancelRunGroup(t.ctx, groupId)).toEqual({ status: "cancelled", cancelledRunIds: [runId], signalRunIds: [runId] });
    expect(await t.ctx.repos.runs.findById(runId)).toMatchObject({ status: "cancelled", cancelRequested: true });
    const calls = (await t.ctx.repos.llmCalls.sumByRun(runId)).calls;
    expect((await roundBatchStep(t.ctx, { runId, round: 2, batch: 1 })).summary.stop).toBe("cancelled");
    expect((await t.ctx.repos.llmCalls.sumByRun(runId)).calls).toBe(calls);
    expect((await resumeRunGroup(t.ctx, groupId)).resumedRunIds).toEqual([runId]);
    await completeReplica(t.ctx, runId);
    expect((await t.ctx.repos.runs.findById(runId))?.digest).toBe(expected);
    expect(await resumeRunGroup(t.ctx, groupId)).toEqual({ status: "completed", resumedRunIds: [] });
    await t.close();
  });
});
