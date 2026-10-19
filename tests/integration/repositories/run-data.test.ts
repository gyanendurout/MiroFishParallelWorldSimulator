// tests/integration/repositories/run-data.test.ts — run reads, ledger reads and run-state writes of T2.1c (G1 review)
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "@/lib/db/client";
import { createRepositories, type NewLlmCall, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import { NotFoundError, ValidationError } from "@/lib/utils/errors";
import { newId } from "@/lib/utils/ids";

import {
  agentRow,
  makeRunFixture,
  makeRunGroup,
  makeScenario,
  makeWorld,
  NOW,
  RUN_CONFIG,
} from "../helpers/factories";

const BACKSLASH = String.fromCharCode(92);

/** Agents inserted in reverse index order and posts in reverse seq order, so id order is the opposite of the total order. */
async function reversedFixture(db: Database) {
  const repos = createRepositories(db);
  const scenario = await makeScenario(db);
  const world = await makeWorld(db, scenario.id);
  const agents = await repos.agents.upsertMany([2, 1, 0].map((i) => agentRow(world.id, i)));
  const { runs } = await makeRunGroup(db, scenario.id, world.id, 1);
  const runId = runs[0]?.id ?? "";
  const post = (seq: number) => ({
    worldId: world.id,
    runId,
    round: 1,
    seq,
    simMinute: 600,
    platform: "feed" as const,
    kind: "post" as const,
    authorAgentId: agents[0]?.id ?? null,
    content: `post ${seq}`,
    sentiment: 0,
    mentionsSubject: false,
  });
  const posts = await repos.posts.upsertMany([post(100003), post(100001)]);
  const indexOf = new Map(agents.map((a) => [a.id, a.index]));
  const seqOf = new Map(posts.map((p) => [p.id, p.seq]));
  const agent = (index: number): string => agents.find((a) => a.index === index)?.id ?? "";
  const postOf = (seq: number): string => posts.find((p) => p.seq === seq)?.id ?? "";
  return { scenario, runId, agent, postOf, indexOf, seqOf };
}

function ledgerRow(scenarioId: string, runId: string, stepId: string, costUsd: number): NewLlmCall {
  return {
    scenarioId,
    refType: "run",
    refId: runId,
    runId,
    worldId: null,
    reportId: null,
    interviewId: null,
    stepId,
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
    costUsd,
    latencyMs: 0,
    finishReason: "stop",
    errorCode: null,
    promptText: null,
    completionText: null,
  };
}

describe("run reads and ledger reads (T2.1c, G1 review)", () => {
  let t: TestDatabase;
  let repos: Repositories;
  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("lists reactions in (round, post seq, agent index) order, whatever the id order", async () => {
    const f = await reversedFixture(t.db);
    await repos.posts.upsertReactions([
      { runId: f.runId, round: 2, postId: f.postOf(100001), agentId: f.agent(1), kind: "like" },
      { runId: f.runId, round: 1, postId: f.postOf(100003), agentId: f.agent(1), kind: "like" },
      { runId: f.runId, round: 1, postId: f.postOf(100001), agentId: f.agent(2), kind: "like" },
      { runId: f.runId, round: 1, postId: f.postOf(100001), agentId: f.agent(0), kind: "like" },
    ]);
    const rows = await repos.posts.listReactions(f.runId, { fromRound: 1, toRound: 2 });
    expect(rows.map((r) => [r.round, f.seqOf.get(r.postId), f.indexOf.get(r.agentId)])).toEqual([
      [1, 100001, 0],
      [1, 100001, 2],
      [1, 100003, 1],
      [2, 100001, 1],
    ]);
  });

  it("lists exposures in (round, agent index) order within the round window", async () => {
    const f = await reversedFixture(t.db);
    const exposure = (round: number, index: number) => ({
      runId: f.runId,
      round,
      agentId: f.agent(index),
      postIds: [f.postOf(100001)],
      threadIds: [],
      seenReplyIds: [],
      subjectExposed: false,
      subjectItemCount: 0,
      newItemCount: 1,
    });
    await repos.posts.upsertExposures([
      exposure(2, 0),
      exposure(1, 0),
      exposure(1, 2),
      exposure(1, 1),
    ]);
    const rows = await repos.posts.listExposures(f.runId, { fromRound: 1, toRound: 1 });
    expect(rows.map((e) => [e.round, f.indexOf.get(e.agentId)])).toEqual([
      [1, 0],
      [1, 1],
      [1, 2],
    ]);
  });

  it("lists the run's ledger rows and costs, and sums a step-name prefix literally (no LIKE wildcards)", async () => {
    const { scenario, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    await repos.llmCalls.insertMany([
      ledgerRow(scenario.id, runId, "round-01-batch-01", 0.125),
      ledgerRow(scenario.id, runId, "round-02-batch-01", 0.25),
    ]);
    expect((await repos.llmCalls.listByRun(runId)).map((c) => c.stepId)).toEqual([
      "round-01-batch-01",
      "round-02-batch-01",
    ]);
    expect(await repos.llmCalls.costsByRun(runId)).toEqual([
      { purpose: "agent_turn", costUsd: 0.125 },
      { purpose: "agent_turn", costUsd: 0.25 },
    ]);
    const sum = (stepPrefix?: string) =>
      repos.llmCalls.sumByRef({
        refType: "run",
        refId: runId,
        ...(stepPrefix === undefined ? {} : { stepPrefix }),
      });
    expect(
      await Promise.all([
        sum(),
        sum("round-01-"),
        sum("round_01"),
        sum("%"),
        sum(`round-0${BACKSLASH}`),
      ]),
    ).toEqual([
      { costUsd: 0.375, calls: 2 },
      { costUsd: 0.125, calls: 1 },
      { costUsd: 0, calls: 0 },
      { costUsd: 0, calls: 0 },
      { costUsd: 0, calls: 0 },
    ]);
  });
});

describe("run-state writes (T2.1c, G1 review)", () => {
  let t: TestDatabase;
  let repos: Repositories;
  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("charges a run's group and refuses a missing run, with or without an amount", async () => {
    const { group, runs } = await makeRunFixture(t.db);
    await repos.runGroups.addRunCost(runs[0]?.id ?? "", 0.125);
    await repos.runGroups.addRunCost(runs[1]?.id ?? "", 0);
    expect((await repos.runGroups.findById(group.id))?.costUsd).toBe(0.125);
    await expect(repos.runGroups.addRunCost(newId(), 0.1)).rejects.toBeInstanceOf(NotFoundError);
    await expect(repos.runGroups.addRunCost(newId(), 0)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("writes world vars, the run config and a cleared completed_at; an empty patch changes nothing", async () => {
    const { runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const config = { ...RUN_CONFIG, promptVersions: { agentTurn: "agent-turn@1" } };
    await repos.runs.update(runId, { completedAt: NOW });
    await repos.runs.updateState(runId, { worldVars: { price: 249 } });
    await repos.runs.updateState(runId, { config, completedAt: null });
    await repos.runs.updateState(runId, {});
    expect(await repos.runs.findById(runId)).toMatchObject({
      worldVars: { price: 249 },
      config,
      completedAt: null,
    });
  });

  it("refuses invalid world vars and a missing run", async () => {
    const { runs } = await makeRunFixture(t.db);
    await expect(
      repos.runs.updateState(runs[0]?.id ?? "", { worldVars: { "Bad Key": 1 } }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      repos.runs.updateState(newId(), { worldVars: { price: 1 } }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(repos.runs.updateState(newId(), {})).rejects.toBeInstanceOf(NotFoundError);
  });
});
