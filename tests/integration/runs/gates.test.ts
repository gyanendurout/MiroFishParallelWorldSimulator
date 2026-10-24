import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { RunRecord } from "@/lib/db/repositories";
import { checkCostGate } from "@/lib/engine/runs/gates";
import { loadRunScope, runRef } from "@/lib/engine/runs/scope";

import { createRunGroup, createWorldRow, seedScenario } from "../helpers/engine-factories";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("cost gate and run scope (ENGINE §16.4)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  async function freshRun(): Promise<RunRecord> {
    const { scenario } = await seedScenario(t.ctx);
    const world = await createWorldRow(t.ctx, scenario.id, { size: 20, seed: 7 });
    const { runs } = await createRunGroup(t.ctx, { world, config: { replicas: 1 } });
    const run = runs[0];
    if (!run) throw new Error("expected a run");
    return run;
  }

  async function charge(run: RunRecord, costUsd: number): Promise<void> {
    await t.ctx.repos.runs.addCost(run.id, { costUsd, llmCalls: 0 });
    await t.ctx.repos.runGroups.addRunCost(run.id, costUsd);
  }

  const ledgerTurns = (run: RunRecord, count: number, costUsd: number) =>
    Array.from({ length: count }, () => ({
      ...runRef(run), role: "agent" as const, purpose: "agent_turn" as const, provider: "mock", model: "mock", promptVersion: "turn@1", status: "ok" as const, costUsd,
    }));

  it("lets work through below both caps, using the price-table estimate before 5 calls exist", async () => {
    const run = await freshRun();
    const gate = await checkCostGate(t.ctx, run, { turns: 100, summaries: 0, narratives: 0 });
    expect(gate.stop).toBeNull();
    expect(gate.projectedUsd).toBeCloseTo(100 * ((850 * 0.01 + 900 * 0.1 + 250 * 0.5) / 1e6), 9);
    expect([gate.costSoFarUsd, gate.groupCostUsd, gate.capUsd]).toEqual([0, 0, 2]);
  });

  it("stops on the replica cap first, then the group cap, from the ledger-charged costs", async () => {
    const run = await freshRun();
    await charge(run, 1.99);
    expect((await checkCostGate(t.ctx, run, { turns: 0, summaries: 0, narratives: 1 })).stop).toBe("cost_cap");
    const other = await freshRun();
    await t.ctx.repos.runGroups.addRunCost(other.id, 9.99);
    const gate = await checkCostGate(t.ctx, other, { turns: 0, summaries: 0, narratives: 1 });
    expect([gate.stop, gate.capUsd, gate.groupCostUsd]).toEqual(["group_cost_cap", 10, 9.99]);
  });

  it("projects from this run's ledger mean once 5 calls exist", async () => {
    const run = await freshRun();
    await t.ctx.repos.llmCalls.insertMany(ledgerTurns(run, 5, 0.02));
    const gate = await checkCostGate(t.ctx, run, { turns: 10, summaries: 0, narratives: 0 });
    expect(gate.projectedUsd).toBeCloseTo(0.2, 12);
    expect(gate.stop).toBeNull();
    expect((await checkCostGate(t.ctx, run, { turns: 101, summaries: 0, narratives: 0 })).stop).toBe("cost_cap");
  });

  it("averages answered calls only and checks the replica cap before the group cap", async () => {
    const run = await freshRun();
    const failed = ledgerTurns(run, 5, 0).map((row) => ({ ...row, status: "failed" as const }));
    await t.ctx.repos.llmCalls.insertMany([...failed, ...ledgerTurns(run, 5, 0.02)]);
    expect((await checkCostGate(t.ctx, run, { turns: 10, summaries: 0, narratives: 0 })).projectedUsd).toBeCloseTo(0.2, 12);
    await charge(run, 1.99);
    await t.ctx.repos.runGroups.addRunCost(run.id, 9.99);
    expect((await checkCostGate(t.ctx, run, { turns: 0, summaries: 0, narratives: 1 })).stop).toBe("cost_cap");
  });

  it("rejects a scope whose world has no spec, and names the ledger owner of a replica", async () => {
    const run = await freshRun();
    await expect(loadRunScope(t.ctx, run.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(runRef(run)).toEqual({ scenarioId: run.scenarioId, refType: "run", refId: run.id, worldId: run.worldId, runId: run.id });
  });
});
