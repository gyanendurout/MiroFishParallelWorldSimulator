// tests/integration/runs/replica-stops.test.ts — a replica stops at the cancel gate and at the cost cap (ENGINE §16.4, §16.5)
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildWorld, createRunGroup, scenarioWithKnowledge } from "../helpers/engine-factories";
import { runReplica } from "../helpers/run-replica";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("replica stops (mock)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  async function freshRun(seed: number): Promise<string> {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await buildWorld(t.ctx, scenario.id, { size: 12, seed });
    const { runs } = await createRunGroup(t.ctx, { world, config: { replicas: 1 } });
    return runs[0]?.id ?? "";
  }

  it("stops before any work when cancel was requested", async () => {
    const runId = await freshRun(21);
    await t.ctx.repos.runs.update(runId, { cancelRequested: true });
    expect(await runReplica(t.ctx, runId)).toEqual({ steps: ["init"], stop: "cancelled" });
    expect(await t.ctx.repos.runRounds.listRange(runId)).toEqual([]);
  });

  it("at the cost cap skips the round's remaining turns without a call, still settles the round and surfaces cost_cap", async () => {
    const runId = await freshRun(22);
    await t.ctx.repos.runs.addCost(runId, { costUsd: 1.999_999, llmCalls: 0 });
    const trace = await runReplica(t.ctx, runId);
    expect([trace.stop, trace.steps]).toEqual(["cost_cap", ["init", "round-01-events", "round-01-batch-01", "round-01-settle"]]);
    expect((await t.ctx.repos.llmCalls.listByRun(runId)).filter((c) => c.purpose === "agent_turn")).toEqual([]);
    const states = await t.ctx.repos.agentStates.listByRound(runId, 1);
    expect(states.every((s) => !s.active && s.turnStatus === null)).toBe(true);
    const [round1] = await t.ctx.repos.runRounds.listRange(runId, { from: 1, to: 1 });
    expect([round1?.status, round1?.metrics?.round]).toEqual(["settled", 1]);
    expect((await t.ctx.repos.runs.findById(runId))?.currentRound).toBe(1);
  });
});
