import { describe, expect, it } from "vitest";

import { replicaSetup } from "../helpers/canonical";
import { completeReplica } from "../helpers/run-replica";
import { createTestEngine } from "../helpers/test-context";

describe("cost cap (ENGINE §16.4, FR-COST-04)", () => {
  it("stops before the batch that would overspend, settles the round and ends completed_partial", async () => {
    const t = await createTestEngine({ usdPerCall: 1 }); // every mock attempt costs $1 in the ledger (D49)
    const { runId, groupId } = await replicaSetup(t.ctx, { maxCostUsd: 10 });
    const done = await completeReplica(t.ctx, runId);
    const run = await t.ctx.repos.runs.findById(runId);
    expect([done.stop, done.finalize?.status, run?.partialReason]).toEqual(["cost_cap", "completed_partial", "cost_cap"]);
    expect(run?.costUsd).toBeGreaterThan(0);
    expect(run?.costUsd ?? Infinity).toBeLessThanOrEqual(10);
    expect(run?.costUsd).toBe((await t.ctx.repos.llmCalls.sumByRun(runId)).costUsd);
    const stoppedIn = Number(done.steps.findLast((s) => s.endsWith("-settle"))?.slice(6, 8));
    expect(done.steps).not.toContain(`round-0${stoppedIn + 1}-events`);
    expect((await t.ctx.repos.agentStates.listByRound(runId, stoppedIn)).every((s) => !s.active && s.turnStatus === null)).toBe(true);
    const [round] = await t.ctx.repos.runRounds.listRange(runId, { from: stoppedIn, to: stoppedIn });
    expect(round?.status).toBe("settled");
    expect(await t.ctx.repos.runGroups.findById(groupId)).toMatchObject({ status: "completed_partial", partialReason: "cost_cap", costUsd: run?.costUsd });
    await t.close();
  });

  it("ends completed_partial with group_cost_cap when the group's spend is already above its cap (mock calls cost 0, so pre-charge)", async () => {
    const t = await createTestEngine();
    const { runId, groupId } = await replicaSetup(t.ctx, { maxGroupCostUsd: 3 });
    await t.ctx.repos.runGroups.addRunCost(runId, 3.5);
    const done = await completeReplica(t.ctx, runId);
    const run = await t.ctx.repos.runs.findById(runId);
    expect([done.stop, done.finalize?.status, run?.partialReason, run?.currentRound]).toEqual(["group_cost_cap", "completed_partial", "group_cost_cap", 1]);
    expect(await t.ctx.repos.runGroups.findById(groupId)).toMatchObject({ status: "completed_partial", partialReason: "group_cost_cap" });
    await t.close();
  });

  it("ends completed_partial with step_budget after the round that would exceed the step guard", async () => {
    const t = await createTestEngine();
    const { runId, groupId } = await replicaSetup(t.ctx);
    const tight = { ...t.ctx, limits: { ...t.ctx.limits, stepGuardLimit: 3 } };
    const done = await completeReplica(tight, runId);
    const run = await t.ctx.repos.runs.findById(runId);
    expect([done.stop, done.finalize?.status, run?.partialReason, run?.currentRound]).toEqual(["step_budget", "completed_partial", "step_budget", 1]);
    expect((await t.ctx.repos.runGroups.findById(groupId))?.partialReason).toBe("step_budget");
    await t.close();
  });
});
