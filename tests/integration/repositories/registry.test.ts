import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import { initialRunProgress } from "@/lib/engine/schemas/progress";

import {
  BASE_SEED,
  ESTIMATE,
  NOW,
  RUN_CONFIG,
  makeScenario,
  makeWorld,
} from "../helpers/factories";

/** The methods API commands call (Phase 3 plan section 1.2); each must be a bound function. */
const COMMAND_METHODS: Readonly<Record<string, readonly string[]>> = {
  scenarios: ["insert", "findById", "findByRequestId", "update", "remove"],
  seeds: ["insert", "findById", "listByScenario", "remove"],
  worlds: ["insert", "findById", "findByRequestId", "update", "listByScenario"],
  agents: ["findById"],
  communities: ["listByWorld"],
  runGroups: ["insert", "findById", "findByRequestId", "update", "listByScenario"],
  runs: ["insertMany", "findById", "listByGroup", "update", "countActive"],
  runEvents: ["insertMany", "listByGroup"],
  narratives: ["listByRun"],
  reports: ["insert", "findById", "findByRequestId", "update", "listByScenario"],
  interviews: ["insert", "findById", "findByRequestId", "update", "listByScenario"],
  llmCalls: ["lastOutcomes"],
  jobEvents: ["append", "appendStatus", "listByRun"],
};

describe("repository registry (ARCHITECTURE.md section 7.3)", () => {
  let t: TestDatabase;
  let repos: Repositories;

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("binds every method commands call, plus transaction()", () => {
    const registry = repos as unknown as Record<string, Record<string, unknown>>;
    const missing = Object.entries(COMMAND_METHODS).flatMap(([aggregate, methods]) =>
      methods
        .filter((m) => typeof registry[aggregate]?.[m] !== "function")
        .map((m) => `${aggregate}.${m}`),
    );

    expect(missing).toEqual([]);
    expect(typeof repos.transaction).toBe("function");
  });

  it("creates a group, its replicas and its events with the primitives in one transaction", async () => {
    const scenario = await makeScenario(t.db);
    const world = await makeWorld(t.db, scenario.id);

    const group = await repos.transaction(async (tx) => {
      const created = await tx.runGroups.insert({
        scenarioId: scenario.id,
        worldId: world.id,
        label: "$249",
        variant: { label: "$249", description: "", variables: { price: 249 } },
        config: RUN_CONFIG,
        baseSeed: BASE_SEED,
        replicas: 1,
        estimate: ESTIMATE,
      });
      await tx.runs.insertMany([
        {
          runGroupId: created.id,
          worldId: world.id,
          scenarioId: scenario.id,
          replicaIndex: 0,
          seed: BASE_SEED,
          config: RUN_CONFIG,
          totalRounds: 3,
          progress: initialRunProgress(NOW, 3),
        },
      ]);
      await tx.runEvents.insertMany([
        {
          runGroupId: created.id,
          ordinal: 0,
          simMinute: 540,
          round: 1,
          authorKind: "brand",
          authorLabel: "Brand",
          platform: "feed",
          title: "Launch post",
          content: "The Apex is here.",
          sentiment: 0.6,
        },
      ]);
      await tx.jobEvents.appendStatus({
        scenarioId: scenario.id,
        refType: "run_group",
        refId: created.id,
        from: null,
        to: "queued",
      });
      return created;
    });

    expect(await repos.runs.listByGroup(group.id)).toHaveLength(1);
    expect((await repos.runEvents.listByGroup(group.id)).map((e) => e.title)).toEqual([
      "Launch post",
    ]);
    expect(await repos.jobEvents.list({ refType: "run_group", refId: group.id, limit: 5 })).toEqual(
      [expect.objectContaining({ code: "run_group.status", data: { from: null, to: "queued" } })],
    );
  });

  it("rolls back every write when the transaction callback throws", async () => {
    const scenario = await makeScenario(t.db);

    await expect(
      repos.transaction(async (tx) => {
        await tx.seeds.insert({
          scenarioId: scenario.id,
          kind: "text",
          title: "Facts",
          contentText: "Apex facts.",
        });
        throw new Error("enqueue failed");
      }),
    ).rejects.toThrow("enqueue failed");

    expect(await repos.seeds.listByScenario(scenario.id)).toEqual([]);
  });

  it("applies raw updates without state checks or status events", async () => {
    const scenario = await makeScenario(t.db);

    const updated = await repos.scenarios.update(scenario.id, { status: "ingesting" });
    await repos.runs.countActive();

    expect(updated.status).toBe("ingesting");
    expect(
      await repos.jobEvents.list({ refType: "scenario", refId: scenario.id, limit: 5 }),
    ).toEqual([]);
  });

  it("stores caller-computed seed stats and lists interviews by scenario", async () => {
    const scenario = await makeScenario(t.db);
    const seed = await repos.seeds.insert({
      scenarioId: scenario.id,
      kind: "text",
      title: "Facts",
      contentText: "The Apex costs $249.",
      wordCount: 4,
      contentHash: "f".repeat(64),
    });

    expect(seed).toMatchObject({ wordCount: 4, charCount: 20, contentHash: "f".repeat(64) });
    expect(await repos.interviews.listByScenario(scenario.id)).toEqual([]);
  });
});
