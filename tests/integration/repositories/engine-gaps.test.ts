// tests/integration/repositories/engine-gaps.test.ts
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import { createProgressReporter } from "@/lib/jobs/progress";

import { makeRunFixture } from "../helpers/factories";

describe("Phase 2 gap fills (§1 gaps)", () => {
  let t: TestDatabase;
  let repos: Repositories;
  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("stages per-chunk extractions idempotently and clears them (D4)", async () => {
    const { scenario } = await makeRunFixture(t.db);
    const seed = await repos.seeds.insert({
      scenarioId: scenario.id,
      kind: "text",
      title: "Notes",
      contentText: "Kestrel launches.",
    });
    const row = {
      scenarioId: scenario.id,
      seedDocumentId: seed.id,
      chunkIndex: 0,
      model: "mock",
      promptVersion: "kg-extract@1",
      extraction: { entities: [], relations: [], facts: [] },
    };
    await repos.knowledge.upsertStaging([row, { ...row, chunkIndex: 1 }]);
    await repos.knowledge.upsertStaging([{ ...row, model: "mock-2" }]);
    expect(
      (await repos.knowledge.listStaging(scenario.id)).map((r) => [r.chunkIndex, r.model]),
    ).toEqual([
      [0, "mock-2"],
      [1, "mock"],
    ]);
    await repos.knowledge.clearStaging(scenario.id);
    expect(await repos.knowledge.listStaging(scenario.id)).toEqual([]);
  });

  it("lists a run's reactions, exposures and ledger rows, sums the ledger, charges the group, sets world vars and resets one round", async () => {
    const { scenario, world, agents, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const [a, b] = agents;
    if (!a || !b) throw new Error("fixture");
    const post = (round: number, seq: number) => ({
      worldId: world.id,
      runId,
      round,
      seq,
      simMinute: 600 + round,
      platform: "feed" as const,
      kind: "post" as const,
      authorAgentId: a.id,
      authorLabel: a.name,
      content: `round ${round}`,
      sentiment: 0,
      mentionsSubject: false,
    });
    const [p1, p2] = await repos.posts.upsertMany([post(1, 100001), post(2, 200001)]);
    if (!p1 || !p2) throw new Error("posts");
    await repos.posts.upsertReactions([
      { runId, round: 1, postId: p1.id, agentId: b.id, kind: "like" },
      { runId, round: 2, postId: p2.id, agentId: b.id, kind: "like" },
    ]);
    await repos.posts.upsertExposures(
      [1, 2].map((round) => ({
        runId,
        round,
        agentId: b.id,
        postIds: [p1.id],
        threadIds: [],
        seenReplyIds: [],
        subjectExposed: false,
        subjectItemCount: 0,
        newItemCount: 1,
      })),
    );
    await repos.llmCalls.insertMany([
      {
        scenarioId: scenario.id,
        refType: "run",
        refId: runId,
        runId,
        worldId: null,
        reportId: null,
        interviewId: null,
        stepId: "round-01-batch-01",
        role: "agent",
        purpose: "agent_turn",
        provider: "mock",
        model: "mock",
        promptVersion: "agent-turn@1",
        attempt: 1,
        status: "ok",
        inputTokens: 1,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 1,
        reasoningTokens: null,
        costUsd: 0.125,
        latencyMs: 0,
        finishReason: "stop",
        errorCode: null,
        promptText: null,
        completionText: null,
      },
    ]);
    expect([
      (await repos.posts.listReactions(runId, { fromRound: 1, toRound: 2 })).length,
      (await repos.posts.listExposures(runId, { fromRound: 2, toRound: 2 })).length,
    ]).toEqual([2, 1]);
    expect((await repos.llmCalls.listByRun(runId)).map((c) => c.stepId)).toEqual([
      "round-01-batch-01",
    ]);
    expect(await repos.llmCalls.costsByRun(runId)).toEqual([
      { purpose: "agent_turn", costUsd: 0.125 },
    ]);
    expect(
      await repos.llmCalls.sumByRef({ refType: "run", refId: runId, stepPrefix: "round-01-" }),
    ).toEqual({ costUsd: 0.125, calls: 1 });
    expect(
      await repos.llmCalls.sumByRef({ refType: "run", refId: runId, stepPrefix: "round-02-" }),
    ).toEqual({ costUsd: 0, calls: 0 });
    await repos.runGroups.addRunCost(runId, 0.125);
    await repos.runs.updateState(runId, { worldVars: { price: 249 } });
    expect([
      (await repos.runGroups.findById(runs[0]?.runGroupId ?? ""))?.costUsd,
      (await repos.runs.findById(runId))?.worldVars,
    ]).toEqual([0.125, { price: 249 }]);
    await repos.runRounds.reset(runId, 2);
    expect([
      (await repos.posts.listInRounds({ worldId: world.id, runId, fromRound: 1, toRound: 2 })).map(
        (p) => p.round,
      ),
      (await repos.posts.listReactions(runId, { fromRound: 1, toRound: 2 })).map((r) => r.round),
      (await repos.posts.listExposures(runId, { fromRound: 1, toRound: 2 })).map((e) => e.round),
    ]).toEqual([[1], [1], [1]]); // listInRounds is run-scoped (ruling 2026-10-19)
  });

  it("logs job events for a run_group subject without a progress write (D45)", async () => {
    const { group } = await makeRunFixture(t.db);
    const progress = createProgressReporter({
      getDb: async () => t.db,
      subject: { kind: "run_group", id: group.id },
      logLevel: "info",
    });
    await progress.update({ phase: "dispatch" });
    await progress.log("info", "step.completed", "Step dispatch completed");
    expect(
      (await repos.jobEvents.list({ refType: "run_group", refId: group.id, limit: 10 })).map(
        (e) => e.code,
      ),
    ).toEqual(["step.completed"]);
  });
});
