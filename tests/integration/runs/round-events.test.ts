// tests/integration/runs/round-events.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { roundEventsStep } from "@/lib/engine/rounds/events";
import { initRunStep } from "@/lib/engine/runs/init";

import { buildWorld, createRunGroup, scenarioWithKnowledge } from "../helpers/engine-factories";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("init and round-RR-events (mock)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("writes the baseline and the run's seed copies once, applies events once, exposes every agent and plans the batches", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await buildWorld(t.ctx, scenario.id, { size: 12, seed: 7 });
    const { group, runs } = await createRunGroup(t.ctx, {
      world, variables: { price: 249 },
      events: [{ day: 1, time: "10:00", authorKind: "brand", actorRole: "brand", platform: "feed", title: "Launch post", content: "Meet {{subject}} at ${{price}}.", variables: { price: 249 } }],
    });
    const run = runs[0];
    if (!run) throw new Error("expected a run");
    const agents = await t.ctx.repos.agents.listByWorld(world.id);

    const init = await initRunStep(t.ctx, { runId: run.id });
    expect(init.summary).toEqual({ stop: null, startRound: 1, rounds: 3, dispatchCount: 0 });
    expect((await initRunStep(t.ctx, { runId: run.id })).summary).toEqual(init.summary); // a retried init keeps the baseline
    const rounds = await t.ctx.repos.runRounds.listRange(run.id);
    expect(rounds.map((r) => [r.round, r.status])).toEqual([[0, "settled"], [1, "pending"], [2, "pending"], [3, "pending"]]);
    expect(rounds[0]?.metrics?.population).toBe(12);
    expect(await t.ctx.repos.agentStates.listByRound(run.id, 0)).toHaveLength(agents.length);
    const copies = await t.ctx.repos.posts.listInRounds({ worldId: world.id, runId: run.id, fromRound: 0, toRound: 0 });
    const templates = await t.ctx.repos.posts.listTemplates(world.id);
    expect(copies.map((p) => [p.seq, p.kind, p.originPostId, p.baseLikeCount, p.replyCount])).toEqual(templates.map((p) => [p.seq, "seed", p.id, p.likeCount, 0]));
    const stored = await t.ctx.repos.runs.findById(run.id);
    expect([stored?.status, stored?.config.promptVersions]).toEqual(["running", { agentTurn: "agent-turn@1", memorySummary: "memory-summary@1", narratives: "narratives@1" }]);
    expect(stored?.worldVars).not.toHaveProperty("price"); // the event sets it (D51)
    expect((await t.ctx.repos.runGroups.findById(group.id))?.status).toBe("running");

    const first = await roundEventsStep(t.ctx, { runId: run.id, round: 1 });
    const again = await roundEventsStep(t.ctx, { runId: run.id, round: 1 });
    expect(again.summary).toEqual(first.summary);
    const posts = await t.ctx.repos.posts.listInRounds({ worldId: world.id, runId: run.id, fromRound: 1, toRound: 1 });
    expect(posts.map((p) => [p.kind, p.seq, p.content])).toEqual([["event", 190000, "Meet Kestrel Apex Foam at $249."]]);
    const exposures = await t.ctx.repos.posts.listExposures(run.id, { fromRound: 1, toRound: 1 });
    expect(exposures).toHaveLength(agents.length);
    expect(exposures.some((e) => e.postIds.includes(posts[0]?.id ?? "") && e.subjectExposed)).toBe(true);
    const states = await t.ctx.repos.agentStates.listByRound(run.id, 1);
    const [round1] = await t.ctx.repos.runRounds.listRange(run.id, { from: 1, to: 1 });
    expect([round1?.status, round1?.activeCount, round1?.plannedBatches]).toEqual(["running", states.filter((s) => s.active).length, Math.ceil(states.filter((s) => s.active).length / 20)]);
    expect((await t.ctx.repos.runs.findById(run.id))?.worldVars).toMatchObject({ price: 249 });
  });
});
