// lib/engine/metrics/round.test.ts
import { describe, expect, it } from "vitest";

import { RoundMetricsSchema } from "@/lib/engine/schemas";

import { cascades, computeRoundMetrics, histogram, type MetricsPost, type MetricsState, type RoundMetricsInput } from "./round";

const population = [{ id: "a1", segmentId: "A" }, { id: "a2", segmentId: "A" }, { id: "a3", segmentId: "B" }, { id: "a4", segmentId: "B" }];
const state = (agentId: string, awareness: number, sentiment: number, intent: number, over: Partial<MetricsState> = {}): MetricsState =>
  ({ agentId, awareness, sentiment, intent, shadowAwareness: awareness, shadowSentiment: sentiment, shadowIntent: intent, active: false, exposed: true, ...over });
const post = (id: string, seq: number, round: number, kind: MetricsPost["kind"], authorId: string | null, over: Partial<MetricsPost> = {}): MetricsPost =>
  ({ id, seq, round, kind, authorId, parentId: null, quotedId: null, engagement: 0, brandMentions: [], ...over });
const posts = [
  post("p1", 100001, 1, "post", "a1", { engagement: 7, brandMentions: ["subject"] }),
  post("p2", 200001, 2, "reply", "a2", { parentId: "p1", engagement: 2 }),
  post("p3", 200005, 2, "reply", "a3", { parentId: "p2" }),
  post("p4", 200009, 2, "quote", "a4", { quotedId: "p1", brandMentions: ["subject", "leader-flagship"] }),
  post("p5", 200013, 2, "post", "a3", { engagement: 1, brandMentions: ["leader-flagship"] }),
  post("e1", 290000, 2, "event", null, { brandMentions: ["subject"] }),
];
const brandKeys = ["subject", "leader-flagship"];
const base: RoundMetricsInput = { round: 0, simStartMinute: 540, population, states: population.map((a) => state(a.id, 0.5, 0.1, 0.4)), posts: [], likesThisRound: 0, followsThisRound: 0, llmCallsThisRound: 0, brandKeys, baseline: null };
const baseline = computeRoundMetrics(base);
const m = computeRoundMetrics({
  ...base, round: 2, simStartMinute: 900, posts, likesThisRound: 3, followsThisRound: 1, llmCallsThisRound: 4, baseline,
  states: [state("a1", 0.8, 0.6, 0.7, { active: true }), state("a2", 0.6, -0.6, 0.3, { shadowAwareness: 0.4 }), state("a3", 0.2, 0.9, 0.1, { exposed: false }), state("a4", 0.5, 0, 0.65), state("actor", 1, 1, 1)],
});

describe("round metrics (ENGINE §13)", () => {
  it("bins shares with a closed last bin", () => {
    expect(histogram([0.2, 0.6, 1], [-1, -0.6, -0.2, 0.2, 0.6, 1])).toEqual([0, 0, 0, 1 / 3, 2 / 3]);
    expect(histogram([], [0, 0.5, 1])).toEqual([0, 0]);
  });

  it("computes awareness, sentiment over aware agents and intent over the population (actors excluded)", () => {
    expect([m.round, m.simDay, m.simLabel, m.population, m.awarenessRate, m.sentimentMean]).toEqual([2, 1, "Day 1 · 15:00", 4, 0.75, 0]);
    expect(m.sentimentSd).toBeCloseTo(Math.sqrt(0.24), 12);
    expect(m.sentimentHist).toEqual([0, 1 / 3, 1 / 3, 0, 1 / 3]);
    expect([m.negShare, m.posShare, m.intentMean, m.intentTop2Box]).toEqual([1 / 3, 1 / 3, 0.4375, 0.5]);
    expect(m.intentHist).toEqual([0.25, 0.25, 0, 0.5, 0]);
    expect(m.deltaFromBaseline.awarenessRate).toBeCloseTo(-0.25, 12);
    expect(m.deltaFromBaseline.sentimentMean).toBeCloseTo(-0.1, 12);
    expect(m.deltaFromBaseline.intentMean).toBeCloseTo(0.0375, 12);
    expect(m.numericOnly).toEqual({ awarenessRate: 0.5, sentimentMean: 0.3, intentMean: 0.4375 });
  });

  it("counts this round's activity, virality and share of voice", () => {
    expect(m.counts).toEqual({ posts: 1, replies: 2, reposts: 0, quotes: 1, likes: 3, follows: 1, events: 1, activeAgents: 1, exposedAgents: 3, llmCalls: 4 });
    expect(m.virality).toBe(0.5);
    expect(m.shareOfVoice).toEqual({ round: { subject: 0.5, "leader-flagship": 0.5 }, cumulative: { subject: 0.6, "leader-flagship": 0.4 }, mentions: { subject: 3, "leader-flagship": 2 } });
    expect(m.topPosts.map((p) => p.postId)).toEqual(["p1", "p2", "p5", "p3", "p4"]);
  });

  it("measures cascades, E-I and the engagement Gini", () => {
    expect(m.cascades).toEqual({
      top: [{ rootPostId: "p1", seq: 100001, size: 4, depth: 2, breadth: 2 }, { rootPostId: "p5", seq: 200013, size: 1, depth: 0, breadth: 1 }, { rootPostId: "e1", seq: 290000, size: 1, depth: 0, breadth: 1 }],
      count: 3, sizeOneShare: 2 / 3, meanSize: 2, maxSize: 4,
    });
    expect([m.eiIndex, m.eiEdges]).toEqual([1 / 3, { external: 2, internal: 1 }]);
    expect(m.engagementGini).toBeCloseTo(0.55, 12); // [7, 2, 1, 0]: 44 / (2 · 16 · 2.5)
    const chain = [post("r", 1, 1, "post", "a1"), post("c1", 2, 1, "reply", "a2", { parentId: "r" }), post("c2", 3, 1, "reply", "a3", { parentId: "c1" })];
    expect(cascades(chain)).toEqual([{ rootPostId: "r", seq: 1, size: 3, depth: 2, breadth: 1 }]);
  });

  it("breaks every metric down by segment", () => {
    expect(m.bySegment.A).toMatchObject({ n: 2, awarenessRate: 1, sentimentMean: 0, intentMean: 0.5, negShare: 0.5, intentTop2Box: 0.5, posts: 1 });
    expect(m.bySegment.A?.deltaFromBaseline.intentMean).toBeCloseTo(0.1, 12);
    expect(m.bySegment.B).toMatchObject({ n: 2, awarenessRate: 0.5, sentimentMean: 0, intentMean: 0.375, negShare: 0, intentTop2Box: 0.5, posts: 3 });
  });
});

describe("round metrics stay inside the RoundMetrics schema (addendum T1.2: clamp against float drift)", () => {
  const uuid = (n: number): string => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
  const idOf = (id: string): string => uuid(Number(id.replace(/\D/g, "")) || 0);
  const withUuids = posts.map((p) => ({ ...p, id: idOf(p.id), parentId: p.parentId && idOf(p.parentId), quotedId: p.quotedId && idOf(p.quotedId) }));

  it("parses a populated round and a round 0 without posts", () => {
    expect(RoundMetricsSchema.safeParse(computeRoundMetrics({ ...base, round: 2, posts: withUuids, baseline })).success).toBe(true);
    expect(RoundMetricsSchema.safeParse(baseline).success).toBe(true);
    expect(baseline.deltaFromBaseline).toEqual({ awarenessRate: 0, sentimentMean: 0, intentMean: 0 });
  });

  it("clamps means that drift one ulp past the bounds", () => {
    const drift = population.map((a) => state(a.id, 1, 1.0000000000000002, 1.0000000000000002));
    const out = computeRoundMetrics({ ...base, states: drift });
    expect([out.sentimentMean, out.intentMean, out.awarenessRate]).toEqual([1, 1, 1]);
    expect(RoundMetricsSchema.safeParse(out).success).toBe(true);
  });

  it("reports null sentiment when nobody is aware, and an empty population as zeros", () => {
    const unaware = computeRoundMetrics({ ...base, states: population.map((a) => state(a.id, 0.1, 0.9, 0.2)) });
    expect([unaware.awarenessRate, unaware.sentimentMean, unaware.sentimentSd, unaware.negShare, unaware.bySegment.A?.sentimentMean]).toEqual([0, null, null, 0, null]);
    expect(RoundMetricsSchema.safeParse(unaware).success).toBe(true);
    const empty = computeRoundMetrics({ ...base, population: [], states: [] });
    expect([empty.population, empty.awarenessRate, empty.intentMean, empty.eiIndex, empty.bySegment]).toEqual([0, 0, 0, null, {}]);
  });
});
