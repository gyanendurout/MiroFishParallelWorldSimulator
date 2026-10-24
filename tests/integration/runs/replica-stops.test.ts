// tests/integration/runs/replica-stops.test.ts — a replica stops at the cancel gate and at the cost cap (ENGINE §16.4, §16.5)
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { RunConfig } from "@/lib/engine/schemas";
import { roundBatchStep } from "@/lib/engine/rounds/batch";
import { roundEventsStep } from "@/lib/engine/rounds/events";
import { initRunStep } from "@/lib/engine/runs/init";

import { buildWorld, createRunGroup, scenarioWithKnowledge } from "../helpers/engine-factories";
import { runReplica } from "../helpers/run-replica";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("replica stops (mock)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  async function freshRun(seed: number, config: Partial<RunConfig> = {}, size = 12): Promise<string> {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await buildWorld(t.ctx, scenario.id, { size, seed });
    const { runs } = await createRunGroup(t.ctx, { world, config: { replicas: 1, ...config } });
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
  it("a cap hit in a narratives round still completes the round (current_round = r) and skips the narratives", async () => {
    const runId = await freshRun(23, { schedule: { kind: "preset", preset: "uniform-12h", rounds: 1 } });
    await t.ctx.repos.runs.addCost(runId, { costUsd: 1.999_999, llmCalls: 0 });
    const trace = await runReplica(t.ctx, runId);
    expect([trace.stop, trace.steps]).toEqual(["cost_cap", ["init", "round-01-events", "round-01-batch-01", "round-01-settle"]]);
    expect((await t.ctx.repos.runs.findById(runId))?.currentRound).toBe(1);
    expect(await t.ctx.repos.narratives.listByRun(runId)).toEqual([]);
  });

  it("a cap met in batch 2 keeps batch 1's turns and gives the rest of the round no turn", async () => {
    const runId = await freshRun(24, { maxActivePerRound: 40 }, 45);
    await initRunStep(t.ctx, { runId });
    await roundEventsStep(t.ctx, { runId, round: 1 });
    const provisional = await t.ctx.repos.agentStates.listByRound(runId, 1);
    const agents = new Map((await t.ctx.repos.agents.listByWorld((await t.ctx.repos.runs.findById(runId))?.worldId ?? "")).map((a) => [a.id, a.index]));
    const chosen = new Set(provisional.toSorted((a, b) => (agents.get(a.agentId) ?? 0) - (agents.get(b.agentId) ?? 0)).slice(0, 25).map((s) => s.agentId));
    await t.ctx.repos.agentStates.upsertMany(provisional.map((s) => ({ ...s, active: chosen.has(s.agentId) })));
    expect((await roundBatchStep(t.ctx, { runId, round: 1, batch: 1 })).summary.stop).toBeNull();
    await t.ctx.repos.runs.addCost(runId, { costUsd: 2.01, llmCalls: 0 }); // mock calls are free: the ledger mean projects 0
    const capped = await roundBatchStep(t.ctx, { runId, round: 1, batch: 2 });
    expect([capped.summary.stop, capped.events.map((e) => e.code)]).toEqual(["cost_cap", ["cost.cap_reached"]]);
    const states = await t.ctx.repos.agentStates.listByRound(runId, 1);
    const byIndex = states.toSorted((a, b) => (agents.get(a.agentId) ?? 0) - (agents.get(b.agentId) ?? 0)).filter((s) => chosen.has(s.agentId));
    expect(byIndex.slice(0, 20).every((s) => s.active && s.turnStatus === "ok")).toBe(true);
    expect(byIndex.slice(20).every((s) => !s.active && s.turnStatus === null)).toBe(true);
    const [round1] = await t.ctx.repos.runRounds.listRange(runId, { from: 1, to: 1 });
    expect(round1?.completedBatches).toBe(1);
  });
});
