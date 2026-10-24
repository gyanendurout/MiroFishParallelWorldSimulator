// lib/engine/social-graph/build.test.ts
import { describe, expect, it } from "vitest";

import { sampleWorldAgents } from "@/lib/engine/agents/sample";
import { testSpec } from "@/tests/helpers/spec-fixture";

import { buildFollowGraph, followWeight, toGraphAgent, type GraphAgent } from "./build";
import { graphStats, repairCommunities, repairIsolates } from "./validate";

const spec = testSpec();
const world = (n: number, seed: number) => {
  const sampled = sampleWorldAgents({
    spec,
    n,
    worldSeed: seed,
    indices: Array.from({ length: n + spec.namedActors.length }, (_, i) => i),
  });
  return {
    sampled,
    agents: sampled.map((a) =>
      toGraphAgent(a, a.actorRole ? spec.namedActors[a.index - n] : undefined),
    ),
  };
};

describe("follow graph (ENGINE §5.1–5.2)", () => {
  it("weights homophily, community overlap and preferential attachment", () => {
    const base: GraphAgent = {
      index: 0,
      segmentId: "IMP",
      actorRole: null,
      activityTier: "lurker",
      influenceTier: "nano",
      communities: ["gear-talk"],
      interestTags: [],
      outDegreeTarget: 6,
      followerShare: 0,
      actorTags: [],
    };
    expect(followWeight(base, { ...base, index: 1 })).toBeCloseTo(0.2 + 3 + 1.5 + 1, 12);
    expect(
      followWeight(base, {
        ...base,
        index: 2,
        segmentId: "COMP",
        communities: [],
        influenceTier: "macro",
        activityTier: "heavy",
      }),
    ).toBeCloseTo((0.2 + 12) * 1.5, 12);
  });

  it.each([1, 2, 3, 7, 42])(
    "keeps the median out-degree within 8–15 at N = 60 (seed %i, all follows)",
    (seed) => {
      const { agents } = world(60, seed);
      const graph = buildFollowGraph({ agents, worldSeed: seed, segments: spec.segments });
      const stats = graphStats({ edges: graph.edges, agents, repairedIsolates: 0, n: 60 });
      expect(stats.graph.medianOutDegree).toBeGreaterThanOrEqual(8);
      expect(stats.graph.medianOutDegree).toBeLessThanOrEqual(15);
    },
  );

  it("gives macro agents a higher median in-degree than nano agents", () => {
    const { agents } = world(60, 7);
    const graph = buildFollowGraph({ agents, worldSeed: 7, segments: spec.segments });
    expect(
      graphStats({ edges: graph.edges, agents, repairedIsolates: 0, n: 60 }).warnings,
    ).not.toContain("macro_in_degree_not_higher");
  });

  it("is deterministic and never contains self or duplicate follows", () => {
    const { agents } = world(60, 3);
    const a = buildFollowGraph({ agents, worldSeed: 3, segments: spec.segments }).edges;
    expect(buildFollowGraph({ agents, worldSeed: 3, segments: spec.segments }).edges).toEqual(a);
    expect(a.some((e) => e.follower === e.followee)).toBe(false);
    expect(new Set(a.map((e) => `${e.follower}>${e.followee}`)).size).toBe(a.length);
  });
});

describe("repairs (ENGINE §5.3)", () => {
  it("gives every non-lurker out-degree ≥ 2 and in-degree ≥ 1 from same-segment agents", () => {
    const agents: GraphAgent[] = [0, 1, 2, 3].map((index) => ({
      index,
      segmentId: "IMP",
      actorRole: null,
      activityTier: index === 3 ? "lurker" : "regular",
      influenceTier: "nano",
      communities: ["gear-talk"],
      interestTags: [],
      outDegreeTarget: 2,
      followerShare: 0,
      actorTags: [],
    }));
    const fixed = repairIsolates({ edges: [{ follower: 0, followee: 1 }], agents, worldSeed: 9 });
    for (const a of agents.filter((x) => x.activityTier !== "lurker")) {
      expect(fixed.edges.filter((e) => e.follower === a.index).length).toBeGreaterThanOrEqual(2);
      expect(fixed.edges.filter((e) => e.followee === a.index).length).toBeGreaterThanOrEqual(1);
    }
    expect(fixed.repairedIsolates).toBeGreaterThan(0);
  });

  it("fills communities to ≥ 3 members without giving anyone a 4th community", () => {
    const agents: GraphAgent[] = [0, 1, 2, 3, 4].map((index) => ({
      index,
      segmentId: index < 2 ? "VALUE" : "IMP",
      actorRole: null,
      activityTier: "regular",
      influenceTier: "nano",
      communities: index === 4 ? ["general-chat", "gear-talk", "deals-x"] : ["general-chat"],
      interestTags: [],
      outDegreeTarget: 2,
      followerShare: 0,
      actorTags: [],
    }));
    const result = repairCommunities({ agents, communities: spec.communities });
    const members = (slug: string) =>
      result.agents.filter((a) => a.communities.includes(slug)).length;
    expect(members("deals")).toBeGreaterThanOrEqual(3);
    expect(members("gear-talk")).toBeGreaterThanOrEqual(3);
    expect(result.agents.every((a) => a.communities.length <= 3)).toBe(true);
    expect(result.agents.find((a) => a.index === 0)?.communities).toContain("deals"); // VALUE has the highest deals affinity
  });
});
