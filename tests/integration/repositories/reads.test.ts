import { drizzle } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { DRIZZLE_OPTIONS } from "@/lib/db/client";
import { createRepositories, type NewLlmCall, type Repositories } from "@/lib/db/repositories";
import { lastCallOutcomes } from "@/lib/db/repositories/llm-calls";
import { seedTextStats } from "@/lib/db/repositories/seed-documents";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import { newId } from "@/lib/utils/ids";

import { NOW, makeRunFixture, makeScenario } from "../helpers/factories";

const LIMITS = { maxSeeds: 20, maxSeedChars: 300_000 };
/** Idempotency keys are client-generated UUIDs (API.md section 1.5). */
const REQUEST = { world: newId(), report: newId(), panel: newId() };
/** Mock-only traffic large enough for the planner to prefer an index over a scan. */
const MOCK_CALLS = 200;

const llmCall = (
  scenarioId: string,
  runId: string,
  provider: string,
  status: "ok" | "failed",
): NewLlmCall => ({
  scenarioId,
  refType: "run",
  refId: runId,
  role: "agent",
  purpose: "agent_turn",
  provider,
  model: "claude-haiku-5-5",
  promptVersion: "agent-turn@1",
  status,
});

describe("repository lookups, lists and patches", () => {
  let t: TestDatabase;
  let repos: Repositories;

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("finds scenarios by example key and worlds by request id, and patches world cost", async () => {
    const scenario = await makeScenario(t.db, { exampleKey: "ex1-premium-ladder" });
    const world = await repos.worlds.insert({
      scenarioId: scenario.id,
      name: "World A v1",
      seed: 7,
      targetSize: 80,
      specSource: "example",
      requestId: REQUEST.world,
    });

    await repos.worlds.update(world.id, { name: "World A v2" });
    await repos.worlds.addCost(world.id, 0.25);
    await repos.worlds.addCost(world.id, 0.5);

    expect((await repos.scenarios.findByExampleKey("ex1-premium-ladder"))?.id).toBe(scenario.id);
    expect((await repos.worlds.findByRequestId(REQUEST.world))?.id).toBe(world.id);
    expect(await repos.worlds.findById(world.id)).toMatchObject({
      name: "World A v2",
      costUsd: 0.75,
    });
    expect((await repos.worlds.listByScenario(scenario.id)).map((w) => w.id)).toEqual([world.id]);
    expect(await repos.worlds.findById(newId())).toBeNull();
  });

  it("reads agents, follows and communities of a world", async () => {
    const { world, agents } = await makeRunFixture(t.db);
    const [a, b] = agents;
    if (!a || !b) throw new Error("agents missing");
    await repos.agents.insertFollows([
      { worldId: world.id, followerId: a.id, followeeId: b.id, origin: "initial" },
    ]);
    await repos.communities.upsertMany([
      {
        worldId: world.id,
        slug: "gear-talk",
        name: "Gear talk",
        description: "Paddles.",
        topicTags: ["gear"],
      },
    ]);

    expect((await repos.agents.findById(a.id))?.handle).toBe("@agent_0");
    expect((await repos.agents.findByIds([b.id, a.id])).map((x) => x.index).sort()).toEqual([0, 1]);
    expect(await repos.agents.listFollows(world.id)).toEqual([
      expect.objectContaining({ followerId: a.id }),
    ]);
    expect((await repos.communities.listByWorld(world.id)).map((c) => c.slug)).toEqual([
      "gear-talk",
    ]);
  });

  it("lists run groups, run events and patches the group aggregate fields", async () => {
    const { scenario, group } = await makeRunFixture(t.db);

    const patched = await repos.runGroups.update(group.id, { startedAt: NOW });

    expect(patched.startedAt?.toISOString()).toBe(NOW.toISOString());
    expect((await repos.runGroups.findById(group.id))?.id).toBe(group.id);
    expect((await repos.runGroups.listByScenario(scenario.id)).map((g) => g.id)).toEqual([
      group.id,
    ]);
    expect(await repos.runEvents.listByGroup(group.id)).toEqual([]);
    expect(await repos.runGroups.findByRequestId(newId())).toBeNull();
  });

  it("lists seeds, marks them extracted and computes text stats", async () => {
    const scenario = await makeScenario(t.db);
    const seed = await repos.seeds.insertChecked(
      {
        scenarioId: scenario.id,
        kind: "text",
        title: "Facts",
        contentText: "The Apex costs $249.",
      },
      LIMITS,
    );

    const marked = await repos.seeds.markExtracted(scenario.id, NOW);

    expect(marked).toBe(1);
    expect((await repos.seeds.findById(seed.id))?.extractedAt?.toISOString()).toBe(
      NOW.toISOString(),
    );
    expect((await repos.seeds.listByScenario(scenario.id)).map((s) => s.title)).toEqual(["Facts"]);
    expect(seedTextStats("  ")).toMatchObject({ charCount: 2, wordCount: 0, tokenEstimate: 1 });
  });

  it("replaces the narratives of one round and lists them by round", async () => {
    const { runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const narrative = (title: string) => ({
      kind: "narrative" as const,
      ordinal: 0,
      title,
      summary: "Players debate whether the price is fair.",
      stance: "mixed" as const,
      momentum: "rising" as const,
      shareOfPosts: 0.4,
      model: "mock",
      promptVersion: "narratives@1",
      seed: 1000,
    });

    await repos.narratives.replaceRound(runId, 4, [narrative("Price debate")]);
    await repos.narratives.replaceRound(runId, 4, [narrative("Price debate, again")]);
    await repos.narratives.replaceRound(runId, 8, [narrative("Durability doubts")]);

    expect((await repos.narratives.listByRun(runId, 4)).map((n) => n.title)).toEqual([
      "Price debate, again",
    ]);
    expect(await repos.narratives.listByRun(runId)).toHaveLength(2);
  });

  it("finds, lists and patches reports and interviews", async () => {
    const { scenario, group, runs } = await makeRunFixture(t.db);
    const report = await repos.reports.insert({
      scenarioId: scenario.id,
      runGroupId: group.id,
      template: "market_pulse",
      title: "Pulse",
      isMock: true,
      promptVersion: "report-section@1",
      seed: 1000,
      requestId: REQUEST.report,
    });
    const panel = await repos.interviews.insert({
      scenarioId: scenario.id,
      runGroupId: group.id,
      runId: runs[0]?.id ?? "",
      kind: "panel",
      status: "queued",
      title: "Price panel",
      promptVersion: "panel-answer@1",
      seed: 1000,
      requestId: REQUEST.panel,
    });

    await repos.reports.update(report.id, { title: "Pulse, final", costUsd: 0.1 });
    await repos.interviews.update(panel.id, { costUsd: 0.2 });

    expect((await repos.reports.findByRequestId(REQUEST.report))?.title).toBe("Pulse, final");
    expect((await repos.reports.listByScenario(scenario.id)).map((r) => r.id)).toEqual([report.id]);
    expect((await repos.reports.findById(report.id))?.costUsd).toBe(0.1);
    expect((await repos.interviews.findByRequestId(REQUEST.panel))?.costUsd).toBe(0.2);
    expect((await repos.interviews.listByRunGroup(group.id)).map((i) => i.id)).toEqual([panel.id]);
    expect(await repos.interviews.findById(newId())).toBeNull();
  });

  it("reports the latest real-provider success and failure, ignoring mock calls", async () => {
    const { scenario, runs } = await makeRunFixture(t.db);
    const call = (provider: string, status: "ok" | "failed") =>
      llmCall(scenario.id, runs[0]?.id ?? "", provider, status);

    expect(await repos.llmCalls.lastOutcomes()).toEqual({
      lastSuccessAt: null,
      lastErrorAt: null,
    });
    await repos.llmCalls.insertMany([call("mock", "ok"), call("anthropic", "failed")]);
    const outcome = await repos.llmCalls.lastOutcomes();

    expect(outcome.lastSuccessAt).toBeNull();
    expect(outcome.lastErrorAt).toBeInstanceOf(Date);
  });

  it("reads the latest real-provider outcomes through the partial index among mock calls", async () => {
    // Arrange: mock-only traffic, and every statement lastOutcomes sends.
    const { scenario, runs } = await makeRunFixture(t.db);
    const mock = llmCall(scenario.id, runs[0]?.id ?? "", "mock", "ok");
    await repos.llmCalls.insertMany(Array.from({ length: MOCK_CALLS }, () => mock));
    await t.client.exec("analyze llm_calls");
    const sent: { sql: string; params: unknown[] }[] = [];
    const logger = {
      logQuery: (sql: string, params: unknown[]) => void sent.push({ sql, params }),
    };
    await lastCallOutcomes(drizzle({ client: t.client, ...DRIZZLE_OPTIONS, logger }));

    // Act: plan each statement with sequential scans ruled out, so only index choices compete.
    const plans = await t.client.transaction(async (tx) => {
      await tx.exec("set local enable_seqscan = off");
      const texts: string[] = [];
      for (const statement of sent) {
        const { rows } = await tx.query<{ "QUERY PLAN": string }>(
          `explain ${statement.sql}`,
          statement.params,
        );
        texts.push(rows.map((row) => row["QUERY PLAN"]).join("\n"));
      }
      return texts;
    });

    // Assert
    expect(plans).toHaveLength(2);
    expect(plans.filter((plan) => !plan.includes("llm_calls_real_created_idx"))).toEqual([]);
  });

  it("lists round ranges, an agent's state history (latest first) and stores hot scores", async () => {
    const { world, runs, agents } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const agentId = agents[0]?.id ?? "";
    await repos.runRounds.insertPending(runId, [
      { round: 1, simStartMinute: 540, hours: 12 },
      { round: 2, simStartMinute: 1260, hours: 12 },
      { round: 3, simStartMinute: 1980, hours: 12 },
    ]);
    const state = (round: number) => ({
      runId,
      round,
      agentId,
      awareness: 0.1 * round,
      sentiment: 0,
      intent: 0.2,
      confidence: 0.5,
      stanceText: "Undecided.",
      aware: false,
      shadowAwareness: 0.1 * round,
      shadowSentiment: 0,
      shadowIntent: 0.2,
    });
    await repos.agentStates.upsertMany([state(0), state(1)]);
    const [post] = await repos.posts.upsertMany([
      {
        worldId: world.id,
        runId,
        round: 1,
        seq: 100001,
        simMinute: 600,
        platform: "forum",
        kind: "post",
        title: "Apex thread",
        content: "Thoughts on the Apex?",
        sentiment: 0,
        mentionsSubject: true,
      },
    ]);

    await repos.posts.setHotScores(runId, [{ id: post?.id ?? "", hotScore: 2.5 }]);

    expect(
      (await repos.runRounds.listRange(runId, { from: 2, to: 3 })).map((r) => r.round),
    ).toEqual([2, 3]);
    expect((await repos.agentStates.historyOf(runId, agentId)).map((s) => s.round)).toEqual([1, 0]);
    expect((await repos.posts.findByIds([post?.id ?? ""]))[0]?.hotScore).toBe(2.5);
  });
});
