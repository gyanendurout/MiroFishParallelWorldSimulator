// tests/integration/runs/replica.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildWorld, createRunGroup, scenarioWithKnowledge } from "../helpers/engine-factories";
import { roundSettleStep } from "@/lib/engine/rounds/settle";

import { runDigest, runReplica } from "../helpers/run-replica";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("one replica, 12 agents × 3 rounds (mock; ENGINE §21.2 invariants 2–3)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("settles every round with metrics, monotone awareness and valid posts", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await buildWorld(t.ctx, scenario.id, { size: 12, seed: 7 });
    const { runs } = await createRunGroup(t.ctx, { world, config: { replicas: 1 }, events: [{ day: 1, time: "10:00", authorKind: "brand", actorRole: "brand", platform: "feed", title: "Launch", content: "Meet {{subject}} at ${{price}}.", variables: { price: 249 } }] });
    const runId = runs[0]?.id ?? "";
    const trace = await runReplica(t.ctx, runId);
    expect(trace.steps.filter((s) => !s.includes("-batch-"))).toEqual(["init", "round-01-events", "round-01-settle", "round-02-events", "round-02-settle", "round-03-events", "round-03-settle", "round-03-narratives"]);
    const agents = await t.ctx.repos.agents.listByWorld(world.id);
    const rounds = await t.ctx.repos.runRounds.listRange(runId);
    expect(rounds.map((r) => [r.round, r.status, r.metrics !== null])).toEqual([[0, "settled", true], [1, "settled", true], [2, "settled", true], [3, "settled", true]]);
    expect(await t.ctx.repos.posts.listExposures(runId, { fromRound: 1, toRound: 3 })).toHaveLength(3 * agents.length);
    const states = (await Promise.all([0, 1, 2, 3].map((r) => t.ctx.repos.agentStates.listByRound(runId, r)))).flat();
    expect(states).toHaveLength(4 * agents.length);
    expect(states.every((s) => s.aware === s.awareness >= 0.5 && s.sentiment >= -1 && s.sentiment <= 1 && s.intent >= 0 && s.intent <= 1)).toBe(true);
    for (const a of agents) {
      const path = states.filter((s) => s.agentId === a.id).toSorted((x, y) => x.round - y.round).map((s) => s.awareness);
      expect(path.every((v, i) => i === 0 || v >= (path[i - 1] ?? 0))).toBe(true);
    }
    const all = await t.ctx.repos.posts.listInRounds({ worldId: world.id, runId, fromRound: 0, toRound: 3 });
    const posts = all.filter((p) => p.round >= 1);
    const byId = new Map(all.map((p) => [p.id, p]));
    expect(posts.every((p) => (p.platform === "feed" ? p.content.length <= 280 : p.content.length <= 800))).toBe(true);
    expect(posts.filter((p) => p.kind === "reply").every((p) => p.rootPostId !== null && p.parentPostId !== null && byId.get(p.parentPostId)?.authorAgentId !== p.authorAgentId)).toBe(true);
    expect(posts.filter((p) => p.kind === "event")).toHaveLength(1);
    const reactions = await t.ctx.repos.posts.listReactions(runId, { fromRound: 1, toRound: 3 });
    expect(reactions.every((r) => byId.get(r.postId) !== undefined && byId.get(r.postId)?.authorAgentId !== r.agentId)).toBe(true);
    expect((await t.ctx.repos.runs.findById(runId))?.currentRound).toBe(3);
    expect((await t.ctx.repos.narratives.listByRun(runId)).every((n) => n.round === 3)).toBe(true);
  });
  const launch = [{ day: 1, time: "10:00", authorKind: "brand" as const, actorRole: "brand" as const, platform: "feed" as const, title: "Launch", content: "Meet {{subject}} at ${{price}}.", variables: { price: 249 } }];

  it("settles a round once: a retried settle step leaves states, counters and metrics unchanged", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await buildWorld(t.ctx, scenario.id, { size: 12, seed: 5 });
    const { runs } = await createRunGroup(t.ctx, { world, config: { replicas: 1 }, events: launch });
    const runId = runs[0]?.id ?? "";
    await runReplica(t.ctx, runId);
    const before = await runDigest(t.ctx, runId);
    await roundSettleStep(t.ctx, { runId, round: 3 });
    expect(await runDigest(t.ctx, runId)).toEqual(before);
  });

  it.each([
    ["round-02-settle", "round-02-events"],
    ["round-03-narratives", "round-03-events"],
  ])("a replica resumed after a failure before %s equals an uninterrupted one (mock determinism)", async (failBefore, restartAt) => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await buildWorld(t.ctx, scenario.id, { size: 12, seed: 6 });
    const straight = (await createRunGroup(t.ctx, { world, config: { replicas: 1 }, events: launch, baseSeed: 4242 })).runs[0]?.id ?? "";
    const resumed = (await createRunGroup(t.ctx, { world, config: { replicas: 1 }, events: launch, baseSeed: 4242 })).runs[0]?.id ?? "";
    await runReplica(t.ctx, straight);
    await expect(runReplica(t.ctx, resumed, { failBefore })).rejects.toThrow("injected failure");
    const trace = await runReplica(t.ctx, resumed); // resume: init keeps the baseline and restarts at the unfinished round
    expect(trace.steps.slice(0, 2)).toEqual(["init", restartAt]);
    expect(await runDigest(t.ctx, resumed)).toEqual(await runDigest(t.ctx, straight));
  });
});
