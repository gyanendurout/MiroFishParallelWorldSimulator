import { describe, expect, it } from "vitest";
import type { z } from "zod";

import { AgentAttributesSchema } from "./agent";
import { CostEstimateSchema } from "./cost";
import { EvidencePackSchema } from "./evidence";
import {
  GroupAggregateSchema,
  RoundMetricsSchema,
  SCALAR_METRIC_KEYS,
  SEGMENT_METRIC_KEYS,
} from "./metrics";
import { WorldStatsSchema } from "./world";

/** Stored JSONB documents (DATA_MODEL.md section 5) survive a parse and a JSON round trip unchanged. */
const uuid = (n: number): string => `0192f1b4-0000-7000-8000-${n.toString(16).padStart(12, "0")}`;
const AT = "2026-10-18T09:00:00.000Z";
const without = (record: Readonly<Record<string, unknown>>, key: string) =>
  Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));

function expectRoundTrip(schema: z.ZodType, document: unknown): void {
  const parsed = schema.parse(document);

  expect(parsed).toEqual(document);
  expect(schema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(document);
}

const COST = {
  agentCalls: 1200,
  analystCalls: 40,
  writerCalls: 14,
  inputTokens: 4_800_000,
  cachedInputTokens: 3_900_000,
  outputTokens: 600_000,
  usd: { perReplica: 1.42, group: 4.26, report: 0.31 },
  wallClockMinutes: 11.5,
  priceTableVersion: "anthropic-2026-10-18",
  computedAt: AT,
};

const WORLD_STATS = {
  agents: 80,
  actors: 4,
  bySegment: { NEW: 8, REG: 16 },
  activityTiers: { lurker: 40, occasional: 24, regular: 12, heavy: 4 },
  influenceTiers: { nano: 68, micro: 10, macro: 2 },
  ageSpan: [20, 74],
  regions: 4,
  skepticShare: 0.1,
  baselineSentiment: { mean: 0.05, sd: 0.3 },
  baselineIntent: { mean: 0.2, sd: 0.15 },
  graph: {
    edges: 960,
    meanOutDegree: 12,
    medianOutDegree: 11,
    maxInDegree: 31,
    inDegreeGini: 0.38,
    repairedIsolates: 0,
  },
  communityMembers: { "general-chat": 40 },
  seedPosts: 20,
  promptTokens: { min: 540, median: 700.5, max: 900 },
};

const ATTRIBUTES = {
  segmentId: "REG",
  isSkeptic: false,
  age: 41,
  region: "US-South",
  incomeBand: "middle",
  experience: "intermediate",
  platforms: { feed: 0.7, forum: 0.3 },
  ocean: { o: 0.5, c: 0.5, e: 0.5, a: 0.5, n: 0.5 },
  stubbornness: 0.4,
  priceSensitivity: 3,
  brandAffinity: { subject: 0.1 },
  communities: ["gear-talk"],
  interestTags: ["gear", "reviews", "value"],
  outDegreeTarget: 12,
};

const DELTA = { awarenessRate: 0.1, sentimentMean: 0.02, intentMean: 0.03 };
const METRICS = {
  round: 3,
  simDay: 2,
  simLabel: "Day 2 \u00b7 09:00",
  population: 80,
  awarenessRate: 0.6,
  sentimentMean: 0.12,
  sentimentSd: 0.3,
  sentimentHist: [0.1, 0.2, 0.3, 0.3, 0.1],
  negShare: 0.15,
  posShare: 0.4,
  intentMean: 0.3,
  intentSd: 0.2,
  intentHist: [0.2, 0.2, 0.2, 0.2, 0.2],
  intentTop2Box: 0.25,
  stanceDiversity: 0.3,
  deltaFromBaseline: DELTA,
  counts: {
    posts: 10,
    replies: 5,
    reposts: 1,
    quotes: 1,
    likes: 30,
    follows: 2,
    events: 1,
    activeAgents: 20,
    exposedAgents: 60,
    llmCalls: 20,
  },
  virality: 0.2,
  shareOfVoice: {
    round: { subject: 0.6 },
    cumulative: { subject: 0.5 },
    mentions: { subject: 12 },
  },
  topPosts: [{ postId: uuid(1), seq: 4, engagement: 12, authorSegmentId: null }],
  cascades: {
    top: [{ rootPostId: uuid(2), seq: 1, size: 5, depth: 2, breadth: 3 }],
    count: 4,
    sizeOneShare: 0.5,
    meanSize: 2.1,
    maxSize: 5,
  },
  eiIndex: -0.1,
  eiEdges: { external: 10, internal: 12 },
  engagementGini: 0.4,
  numericOnly: { awarenessRate: 0.55, sentimentMean: 0.1, intentMean: 0.28 },
  bySegment: {
    REG: {
      n: 8,
      awarenessRate: 0.5,
      sentimentMean: 0.1,
      intentMean: 0.3,
      negShare: 0.1,
      intentTop2Box: 0.2,
      posts: 3,
      deltaFromBaseline: DELTA,
    },
  },
};

const BAND = { median: 0.3, p10: 0.25, p90: 0.35, n: 3 };
const SCALAR_BANDS = Object.fromEntries(SCALAR_METRIC_KEYS.map((key) => [key, BAND]));
const SEGMENT_BANDS = Object.fromEntries(SEGMENT_METRIC_KEYS.map((key) => [key, BAND]));
const AGGREGATE = {
  replicasUsed: 3,
  replicaIds: [uuid(3), uuid(4), uuid(5)],
  byRound: [{ round: 0, simDay: 0, n: 3, metrics: SCALAR_BANDS }],
  bySegment: { REG: [{ round: 0, n: 3, metrics: SEGMENT_BANDS }] },
  final: SCALAR_BANDS,
  computedAt: AT,
};

const PACK = {
  version: 1,
  hash: "abc",
  scenario: {
    question: "How will players react to the Kestrel Apex at $249?",
    template: "launch_pricing_memo",
    subject: { name: "Kestrel", aliases: [] },
    competitors: [],
    worldBrief: "Players compare paddles before buying.",
  },
  groups: [
    {
      letter: "A",
      runGroupId: uuid(10),
      label: "Baseline",
      variables: { price: 199 },
      worldId: uuid(11),
      baseSeed: 7,
      replicasUsed: 3,
      runIds: [uuid(12)],
      paired: true,
      preset: "standard",
      schedule: { rounds: 16, days: 8 },
      agents: 80,
      events: [],
    },
  ],
  series: {},
  finals: { A: SCALAR_BANDS },
  segmentFinals: { A: { REG: SEGMENT_BANDS } },
  lifts: [],
  segments: [],
  narratives: [],
  posts: [],
  cascades: [],
  panels: [],
  facts: [],
  cost: { simulationUsd: 4.2, perGroup: { A: 4.2 }, llmCalls: 1200 },
  verdictInputs: null,
  stats: { posts: 0, rounds: 16, replicas: 3, narratives: 0, interviews: 0, eligibleQuotes: 0 },
};

describe("stored JSONB documents round-trip", () => {
  it("run_groups.estimate (CostEstimate) and its whole-number token counts", () => {
    expectRoundTrip(CostEstimateSchema, COST);
    expect(CostEstimateSchema.safeParse({ ...COST, inputTokens: 10.5 }).success).toBe(false);
  });

  it("worlds.stats (WorldStats) with every activity tier", () => {
    expectRoundTrip(WorldStatsSchema, WORLD_STATS);
    const threeTiers = without(WORLD_STATS.activityTiers, "heavy");
    expect(WorldStatsSchema.safeParse({ ...WORLD_STATS, activityTiers: threeTiers }).success).toBe(
      false,
    );
  });

  it("agents.attributes (AgentAttributes)", () => {
    expectRoundTrip(AgentAttributesSchema, ATTRIBUTES);
    expect(AgentAttributesSchema.safeParse({ ...ATTRIBUTES, stubbornness: 0.95 }).success).toBe(
      false,
    );
  });

  it("run_rounds.metrics (RoundMetrics) and the share bounds producers must respect", () => {
    expectRoundTrip(RoundMetricsSchema, METRICS);
    expect(
      RoundMetricsSchema.safeParse({ ...METRICS, sentimentMean: 1.0000000000000002 }).success,
    ).toBe(false);
  });

  it("run_groups.aggregate (GroupAggregate) only with all 14 scalar keys", () => {
    expectRoundTrip(GroupAggregateSchema, AGGREGATE);
    const thirteen = without(SCALAR_BANDS, "counts.posts");
    expect(GroupAggregateSchema.safeParse({ ...AGGREGATE, final: thirteen }).success).toBe(false);
  });

  it("reports.evidence_pack (EvidencePack)", () => {
    expectRoundTrip(EvidencePackSchema, PACK);
    expect(EvidencePackSchema.safeParse({ ...PACK, groups: [] }).success).toBe(false);
  });
});
