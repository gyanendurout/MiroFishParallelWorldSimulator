import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";

import {
  BASE_SEED,
  NOW,
  agentRow,
  makeRunFixture,
  makeScenario,
  makeWorld,
} from "../helpers/factories";

describe("world, agent and run repositories", () => {
  let t: TestDatabase;
  let repos: Repositories;

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("builds a world, stamps built_at when ready and clears its population on rebuild", async () => {
    const scenario = await makeScenario(t.db);
    const world = await makeWorld(t.db, scenario.id);
    await repos.agents.upsertMany([agentRow(world.id, 0), agentRow(world.id, 1)]);

    await repos.worlds.transition(world.id, "building");
    const ready = await repos.worlds.transition(world.id, "ready");
    await repos.worlds.clearPopulation(world.id);

    expect(ready.builtAt).toBeInstanceOf(Date);
    expect(await repos.agents.listByWorld(world.id)).toEqual([]);
  });

  it("upserts agents by (world, index) and keeps follows unique per run", async () => {
    const scenario = await makeScenario(t.db);
    const world = await makeWorld(t.db, scenario.id);
    const [a, b] = await repos.agents.upsertMany([agentRow(world.id, 0), agentRow(world.id, 1)]);
    await repos.agents.upsertMany([agentRow(world.id, 0, { name: "Renamed" })]);
    if (!a || !b) throw new Error("agents missing");

    const initial = {
      worldId: world.id,
      runId: null,
      followerId: a.id,
      followeeId: b.id,
      origin: "initial" as const,
    };
    const inserted = await repos.agents.insertFollows([initial, initial]);

    expect((await repos.agents.listByWorld(world.id)).map((x) => x.name)).toEqual([
      "Renamed",
      "Agent 1",
    ]);
    expect(inserted).toBe(1);
  });

  it("creates a group with seeded replicas and initial progress", async () => {
    const { group, runs } = await makeRunFixture(t.db, { replicas: 3 });

    expect(group.status).toBe("queued");
    expect(runs.map((r) => [r.replicaIndex, r.seed, r.progress.phase])).toEqual([
      [0, BASE_SEED, "queued"],
      [1, BASE_SEED + 1, "queued"],
      [2, BASE_SEED + 2, "queued"],
    ]);
  });

  it("bumps the progress version on every write and ignores writes after the run ends", async () => {
    const { runs } = await makeRunFixture(t.db);
    const run = runs[0];
    if (!run) throw new Error("run missing");

    const first = await repos.runs.mergeProgress(run.id, { phase: "init" }, NOW);
    await repos.runs.transition(run.id, "running");
    await repos.runs.transition(run.id, "completed");
    const late = await repos.runs.mergeProgress(run.id, { phase: "turns" }, NOW);

    expect(first?.version).toBe(1);
    expect(late).toBeNull();
  });

  it("derives the group status and reports a change only once", async () => {
    const { group, runs } = await makeRunFixture(t.db);
    for (const run of runs) {
      await repos.runs.transition(run.id, "running");
      await repos.runs.transition(run.id, "completed");
    }

    const first = await repos.runGroups.recomputeStatus(group.id);
    const second = await repos.runGroups.recomputeStatus(group.id);

    expect(first).toMatchObject({ changed: true, group: { status: "completed" } });
    expect(second.changed).toBe(false);
  });

  it("dispatches at most the free slots, FIFO, and lists them for re-announcement", async () => {
    await makeRunFixture(t.db, { replicas: 3 });

    const claimed = await repos.runs.claimDispatchSlots(2);
    const again = await repos.runs.claimDispatchSlots(2);
    const announced = await repos.runs.listDispatchedQueued();

    expect(claimed.map((c) => c.dispatchCount)).toEqual([1, 1]);
    expect(again).toEqual([]);
    expect(announced.map((a) => a.id)).toEqual(claimed.map((c) => c.id));
    expect(await repos.runs.countActive()).toBe(3);
  });

  it("flags cancellation on unfinished replicas only", async () => {
    const { group, runs } = await makeRunFixture(t.db);
    const [done, open] = runs;
    if (!done || !open) throw new Error("runs missing");
    await repos.runs.transition(done.id, "running");
    await repos.runs.transition(done.id, "completed");

    const flagged = await repos.runs.requestCancel(group.id);

    expect(flagged.map((r) => r.id)).toEqual([open.id]);
    expect(await repos.runs.isCancelRequested(open.id)).toBe(true);
  });

  it("keeps runs.cost_usd equal to the ledger", async () => {
    const { scenario, runs } = await makeRunFixture(t.db);
    const run = runs[0];
    if (!run) throw new Error("run missing");
    const call = {
      scenarioId: scenario.id,
      refType: "run" as const,
      refId: run.id,
      runId: run.id,
      role: "agent" as const,
      purpose: "agent_turn" as const,
      provider: "anthropic",
      model: "claude-haiku-5-5",
      promptVersion: "agent-turn@1",
      status: "ok" as const,
      costUsd: 0.000215,
    };

    await repos.llmCalls.insertMany([call, call]);
    await repos.runs.addCost(run.id, { costUsd: 0.00043, llmCalls: 2 });
    const ledger = await repos.llmCalls.sumByRun(run.id);

    expect(ledger.calls).toBe(2);
    expect(
      Math.abs(ledger.costUsd - ((await repos.runs.findById(run.id))?.costUsd ?? 0)),
    ).toBeLessThan(0.0001);
  });
});
