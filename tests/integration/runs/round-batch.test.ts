// tests/integration/runs/round-batch.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { roundBatchStep } from "@/lib/engine/rounds/batch";
import { roundEventsStep } from "@/lib/engine/rounds/events";
import { initRunStep } from "@/lib/engine/runs/init";

import { buildWorld, createRunGroup, scenarioWithKnowledge } from "../helpers/engine-factories";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("round-RR-batch-BB (mock)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("runs one call per active agent, writes normalised actions and partial states, and is idempotent", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await buildWorld(t.ctx, scenario.id, { size: 12, seed: 7 });
    const { runs } = await createRunGroup(t.ctx, { world, config: { replicas: 1 }, events: [{ day: 1, time: "10:00", authorKind: "brand", actorRole: "brand", platform: "feed", title: "Launch", content: "Meet {{subject}} at ${{price}}.", variables: { price: 249 } }] });
    const runId = runs[0]?.id ?? "";
    await initRunStep(t.ctx, { runId });
    const ev = await roundEventsStep(t.ctx, { runId, round: 1 });
    for (let b = 1; b <= ev.summary.batches; b++) expect((await roundBatchStep(t.ctx, { runId, round: 1, batch: b })).summary.stop).toBeNull();

    const agents = new Map((await t.ctx.repos.agents.listByWorld(world.id)).map((a) => [a.id, a]));
    const states = await t.ctx.repos.agentStates.listByRound(runId, 1);
    const active = states.filter((s) => s.active);
    expect(active.length).toBe(ev.summary.active);
    expect(active.every((s) => s.turnStatus === "ok" && s.evidence !== null && s.activeTurns === 1 && s.lastActiveRound === 1)).toBe(true);
    expect(states.filter((s) => !s.active).every((s) => s.turnStatus === null && s.llmSentiment === null)).toBe(true);
    const calls = (await t.ctx.repos.llmCalls.listByRun(runId)).filter((c) => c.purpose === "agent_turn");
    expect([calls.length, new Set(calls.map((c) => c.stepId)).has("round-01-batch-01")]).toEqual([active.length, true]);
    const [round1] = await t.ctx.repos.runRounds.listRange(runId, { from: 1, to: 1 });
    expect([round1?.completedBatches, round1?.llmCalls]).toEqual([ev.summary.batches, calls.length]);

    const roundPosts = async () => (await t.ctx.repos.posts.listInRounds({ worldId: world.id, runId, fromRound: 1, toRound: 1 })).filter((p) => p.kind !== "event");
    const posts = await roundPosts();
    const byId = new Map((await t.ctx.repos.posts.listInRounds({ worldId: world.id, runId, fromRound: 0, toRound: 1 })).map((p) => [p.id, p]));
    expect(posts.every((p) => active.some((s) => s.agentId === p.authorAgentId))).toBe(true);
    expect(posts.every((p) => (p.platform === "feed" ? p.content.length <= 280 : p.content.length <= 800))).toBe(true);
    expect(posts.every((p) => {
      const index = agents.get(p.authorAgentId ?? "")?.index ?? -1;
      return p.seq >= 100001 + 4 * index && p.seq <= 100003 + 4 * index;
    })).toBe(true);
    expect(posts.filter((p) => p.kind === "reply").every((p) => p.parentPostId !== null && byId.get(p.parentPostId)?.authorAgentId !== p.authorAgentId)).toBe(true);
    expect(posts.filter((p) => p.title !== null).every((p) => p.platform === "forum" && p.parentPostId === null)).toBe(true);

    await roundBatchStep(t.ctx, { runId, round: 1, batch: 1 });
    expect((await roundPosts()).map((p) => p.seq)).toEqual(posts.map((p) => p.seq));
    // a retried batch starts from round r − 1 again: counters and the stance are not applied twice
    const retried = await t.ctx.repos.agentStates.listByRound(runId, 1);
    const view = (rows: typeof states) => rows.map((s) => [s.agentId, s.active, s.activeTurns, s.lastActiveRound, s.stanceText, s.confidence, s.turnStatus, s.memorySummary]);
    expect(view(retried)).toEqual(view(states));

    // a retry whose replies differ (a real model) replaces the batch's actions instead of adding to them
    const quiet = { ...t.ctx, ai: { ...t.ctx.ai, structured: async (args: { fallback?: () => unknown }) => ({ value: args.fallback?.(), status: "fallback", calls: [] }) } } as unknown as typeof t.ctx;
    for (let b = 1; b <= ev.summary.batches; b++) await roundBatchStep(quiet, { runId, round: 1, batch: b });
    expect(await roundPosts()).toEqual([]);
    expect(await t.ctx.repos.posts.listReactions(runId, { fromRound: 1, toRound: 1 })).toEqual([]);
    expect((await t.ctx.repos.agents.listFollows(world.id, runId)).filter((f) => f.runId === runId)).toEqual([]);
    expect((await t.ctx.repos.posts.listInRounds({ worldId: world.id, runId, fromRound: 1, toRound: 1 })).map((p) => p.kind)).toEqual(["event"]);
  });
});
