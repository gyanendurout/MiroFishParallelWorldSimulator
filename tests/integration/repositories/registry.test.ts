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

/**
 * Every registry method (the Phase 1 hand-off, the T1.1 review's `findHeader` projections, the
 * T1.7 closeout's seed copies, progress writes and run header, and the Phase 2 gap fills of T2.1c:
 * knowledge staging, run reads, ledger sums, group spend, run state and the round reset, plus the
 * Phase 3 health check), the keys commands and jobs call; each must be a bound function and nothing
 * else may be registered.
 */
const REGISTRY_METHODS: Readonly<Record<string, readonly string[]>> = {
  scenarios: [
    "insert",
    "findById",
    "findByRequestId",
    "findByExampleKey",
    "list",
    "update",
    "transition",
    "remove",
    "lockForUpdate",
    "summaryOf",
    "listStats",
    "activeJobCount",
    "rowCounts",
  ],
  seeds: ["insert", "insertChecked", "findById", "listByScenario", "remove", "markExtracted"],
  knowledge: [
    "replace",
    "listEntities",
    "listRelations",
    "listFacts",
    "upsertStaging",
    "listStaging",
    "clearStaging",
  ],
  worlds: [
    "insert",
    "findById",
    "findByRequestId",
    "listByScenario",
    "update",
    "addCost",
    "transition",
    "clearPopulation",
    "lockForUpdate",
  ],
  agents: [
    "upsertMany",
    "listByWorld",
    "findById",
    "findByIds",
    "page",
    "listActors",
    "insertFollows",
    "listFollows",
  ],
  communities: ["upsertMany", "listByWorld"],
  runGroups: [
    "insert",
    "createWithReplicas",
    "findById",
    "findByRequestId",
    "countByWorld",
    "listByScenario",
    "update",
    "recomputeStatus",
    "addRunCost",
  ],
  runs: [
    "insertMany",
    "findById",
    "findHeader",
    "lockForUpdate",
    "listByGroup",
    "update",
    "transition",
    "mergeProgress",
    "requestCancel",
    "isCancelRequested",
    "addCost",
    "countActive",
    "claimDispatchSlots",
    "listDispatchedQueued",
    "updateState",
  ],
  runEvents: ["insertMany", "listByGroup"],
  runRounds: ["insertPending", "update", "listRange", "latestSettled", "reset", "clearTurns"],
  agentStates: ["upsertMany", "listByRound", "historyOf", "pageByRound"],
  narratives: ["replaceRound", "listByRun"],
  posts: [
    "upsertMany",
    "findByIds",
    "list",
    "withAuthors",
    "listInRounds",
    "upsertReactions",
    "upsertExposures",
    "listRecentExposures",
    "recountCounters",
    "listReactions",
    "listExposures",
    "setHotScores",
    "listTemplates",
    "materializeSeeds",
  ],
  reports: [
    "insert",
    "findById",
    "findHeader",
    "findByRequestId",
    "listByScenario",
    "update",
    "setProgress",
    "upsertSection",
    "transition",
    "listByRunGroup",
    "lockForUpdate",
  ],
  interviews: [
    "insert",
    "findById",
    "findHeader",
    "findByRequestId",
    "listByScenario",
    "listByRunGroup",
    "appendTurns",
    "appendUserTurn",
    "nextPanelOrdinal",
    "update",
    "setProgress",
    "transition",
    "lockForUpdate",
    "hasCompletedPricePanel",
  ],
  llmCalls: [
    "insertMany",
    "insertOnce",
    "sumByRun",
    "lastOutcomes",
    "spendSummary",
    "listByRun",
    "costsByRun",
    "sumByRef",
  ],
  jobEvents: ["append", "appendStatus", "countStatus", "list", "listByRun", "latestSeqByGroup"],
  health: ["check"],
};
const REGISTRY_METHOD_COUNT = 137;

describe("repository registry (ARCHITECTURE.md section 7.3)", () => {
  let t: TestDatabase;
  let repos: Repositories;

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("binds exactly the registry methods, each as a function, plus transaction()", () => {
    const registry = repos as unknown as Record<string, unknown>;
    const bound = Object.entries(registry)
      .filter(([key]) => key !== "transaction")
      .flatMap(([aggregate, methods]) =>
        Object.entries(methods as Record<string, unknown>).map(
          ([name, fn]) => [`${aggregate}.${name}`, typeof fn] as const,
        ),
      );
    const expected = Object.entries(REGISTRY_METHODS).flatMap(([aggregate, methods]) =>
      methods.map((name) => [`${aggregate}.${name}`, "function"] as const),
    );

    expect(bound.toSorted()).toEqual(expected.toSorted());
    expect(bound).toHaveLength(REGISTRY_METHOD_COUNT);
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
