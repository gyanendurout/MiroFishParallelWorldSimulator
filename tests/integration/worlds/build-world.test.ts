// tests/integration/worlds/build-world.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { failWorld, finalizeWorldStep } from "@/lib/engine/population/world";

import { createTestEngine, type TestEngine } from "../helpers/test-context";
import { buildWorld, createWorldRow, scenarioWithKnowledge } from "../helpers/engine-factories";

describe("build-world steps (mock)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("builds a ready world with final handles, a repaired graph, seed posts and stats", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await buildWorld(t.ctx, scenario.id, { size: 60, seed: 7 });
    expect(world).toMatchObject({ status: "ready", name: "World A v1 · seed 7" });
    expect(world.builtAt).not.toBeNull();
    const agents = await t.ctx.repos.agents.listByWorld(world.id);
    expect(new Set(agents.map((a) => a.handle)).size).toBe(agents.length);
    expect(
      agents.every(
        (a) => /^@[a-z0-9_]{3,20}$/.test(a.handle) && a.systemPrompt.includes(`(${a.handle})`),
      ),
    ).toBe(true);
    const follows = await t.ctx.repos.agents.listFollows(world.id);
    for (const a of agents.filter((x) => x.actorRole === null && x.activityTier !== "lurker")) {
      expect(follows.filter((f) => f.followerId === a.id).length).toBeGreaterThanOrEqual(2);
      expect(follows.some((f) => f.followeeId === a.id)).toBe(true);
    }
    expect(
      agents.every(
        (a) => a.attributes.communities.length >= 1 && a.attributes.communities.length <= 3,
      ),
    ).toBe(true);
    const seeds = await t.ctx.repos.posts.listTemplates(world.id);
    expect(seeds).toHaveLength(15);
    expect(
      seeds.every(
        (p) => p.kind === "seed" && p.runId === null && p.round === 0 && !p.mentionsSubject,
      ),
    ).toBe(true);
    expect(
      seeds.every((p) => p.baseLikeCount === p.likeCount && p.engagement === p.likeCount),
    ).toBe(true);
    expect(world.stats).toMatchObject({ agents: 60, actors: 4, seedPosts: 15 });
    expect(world.stats?.graph.medianOutDegree).toBeGreaterThanOrEqual(8);
    expect(world.stats?.graph.medianOutDegree).toBeLessThanOrEqual(15);
    // Population members only (actors do not count towards the 3-member minimum, ENGINE §4.2).
    expect(Object.values(world.stats?.communityMembers ?? {}).every((n) => n >= 3)).toBe(true);
    expect(
      (await t.ctx.repos.communities.listByWorld(world.id)).every((c) => c.memberCount >= 3),
    ).toBe(true);
  });

  it("builds the same mock world twice: identical agents, follow graph and seed posts", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const snapshot = async (worldId: string) => {
      const agents = await t.ctx.repos.agents.listByWorld(worldId);
      const indexOf = new Map(agents.map((a) => [a.id, a.index]));
      const follows = (await t.ctx.repos.agents.listFollows(worldId))
        .map((f) => [indexOf.get(f.followerId), indexOf.get(f.followeeId)])
        .toSorted(([a, b], [c, d]) => (a ?? 0) - (c ?? 0) || (b ?? 0) - (d ?? 0));
      const seeds = (await t.ctx.repos.posts.listTemplates(worldId)).map((p) => [
        p.seq,
        indexOf.get(p.authorAgentId ?? ""),
        p.platform,
        p.communitySlug,
        p.simMinute,
        p.content,
        p.likeCount,
      ]);
      return {
        agents: agents.map((a) => [
          a.index,
          a.handle,
          a.attributes,
          a.baseline,
          a.persona,
          a.systemPromptHash,
        ]),
        follows,
        seeds,
      };
    };
    const first = await buildWorld(t.ctx, scenario.id, { size: 40, seed: 21 });
    const second = await buildWorld(t.ctx, scenario.id, { size: 40, seed: 21 });
    expect(second.id).not.toBe(first.id);
    expect(await snapshot(second.id)).toEqual(await snapshot(first.id));
    expect(second.stats).toEqual(first.stats);
  });

  it("fails a building world once with its error, and leaves ready worlds alone", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const queued = await createWorldRow(t.ctx, scenario.id, { size: 12, seed: 3 });
    await t.ctx.repos.worlds.transition(queued.id, "building");
    const error = { code: "UPSTREAM_AI", message: "provider down" };
    await failWorld(t.ctx, { worldId: queued.id, error });
    await failWorld(t.ctx, { worldId: queued.id, error });
    const failed = await t.ctx.repos.worlds.findById(queued.id);
    expect([failed?.status, failed?.error?.code]).toEqual(["failed", "UPSTREAM_AI"]);
    const ready = await buildWorld(t.ctx, scenario.id, { size: 12, seed: 4 });
    await failWorld(t.ctx, { worldId: ready.id, error });
    await failWorld(t.ctx, { worldId: "0192f1b4-0000-7000-8000-000000000000", error });
    expect((await t.ctx.repos.worlds.findById(ready.id))?.status).toBe("ready");
    // A retried finalize of a ready world is a no-op transition (same status, same stats).
    await finalizeWorldStep(t.ctx, { worldId: ready.id, graph: ready.stats?.graph ?? EMPTY_GRAPH });
    expect((await t.ctx.repos.worlds.findById(ready.id))?.stats).toEqual(ready.stats);
  });
});

const EMPTY_GRAPH = {
  edges: 0,
  meanOutDegree: 0,
  medianOutDegree: 0,
  maxInDegree: 0,
  inDegreeGini: 0,
  repairedIsolates: 0,
};
