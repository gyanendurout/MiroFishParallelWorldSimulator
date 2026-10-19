// lib/engine/constants.test.ts — pins the code constants against the ENGINE §20 table (G1 review)
import { describe, expect, it } from "vitest";

import { ENV_TUNABLES } from "@/lib/config/limits";

import {
  ACTIVATION,
  BAND,
  DRIFT,
  ENGAGEMENT_WEIGHTS,
  FEED,
  GRAPH,
  MEMORY,
  MERGE,
  NARRATIVES,
  OPINION,
  POPULATION,
  PSM,
  REPORT,
  SAMPLING,
  SEED_POSTS,
  TIER_BASE,
  TURN,
  VERDICT,
} from "./constants";

describe("ENGINE §20 tunables", () => {
  it("knowledge (§2): chunks per step, trigram thresholds and pair cap", () => {
    expect(MERGE).toMatchObject({
      chunksPerStep: 8,
      autoThreshold: 0.9,
      askThreshold: 0.6,
      maxPairs: 200,
    });
  });

  it("population and sampling (§3.2, §4.2)", () => {
    expect(POPULATION).toMatchObject({
      skepticMinShare: 0.1,
      skepticSentiment: -0.25,
      unreleasedAwarenessCap: 0.6,
    });
    expect(SAMPLING).toMatchObject({
      activityShares: [0.5, 0.3, 0.15, 0.05],
      macroFraction: 0.2,
      lambdaMin: 0.1,
      lambdaMax: 0.9,
      lambdaSkeptic: 0.55,
      lambdaOther: 0.4,
      platformUseThreshold: 0.15,
    });
  });

  it("follow graph and seed posts (§5.1, §5.4)", () => {
    expect(GRAPH).toMatchObject({
      degreeBase: 10,
      degreeExponent: 0.5,
      degreeMin: 6,
      degreeMax: 25,
      homophilyWeight: 3,
      communityWeight: 1.5,
      randomWeight: 0.2,
      preferentialAttachment: { nano: 1, micro: 4, macro: 12 },
      reciprocity: 0.25,
    });
    expect(SEED_POSTS).toMatchObject({ share: 0.25, min: 10, max: 75 });
  });

  it("activation (§7): tier bases, mention boost, idle forcing and batch size", () => {
    expect(TIER_BASE).toEqual({ heavy: 0.9, regular: 0.55, occasional: 0.25, lurker: 0.08 });
    expect(ACTIVATION).toMatchObject({ mentionBoost: 0.5, idleForcingRounds: 6, batchSize: 20 });
  });

  it("feed and forum (§8): sizes, weights, ages and the env half-life default", () => {
    expect(FEED).toMatchObject({
      size: 8,
      inNetworkSlots: 4,
      perAuthorCap: 2,
      weights: { recency: 0.35, engagement: 0.25, affinity: 0.25, relevance: 0.15 },
      maxAgeHours: 48,
      threadMaxAgeHours: 72,
      forumThreads: 5,
      repliesPerThread: 2,
      hotDivisorSeconds: 45_000,
    });
    expect(ENV_TUNABLES.FEED_HALF_LIFE_HOURS).toMatchObject({ default: 12, min: 1, max: 72 });
    expect(ENGAGEMENT_WEIGHTS).toEqual({ like: 1, reply: 2, repost: 3, quote: 3 });
  });

  it("turns, drift guard, opinion update and memory (§9–§11)", () => {
    expect(TURN).toMatchObject({
      feedMaxChars: 280,
      forumMaxChars: 800,
      maxActions: 3,
      inputBudgetTokens: 1_800,
    });
    expect(DRIFT).toMatchObject({
      sentimentBase: 0.1,
      sentimentPerEvidence: 0.15,
      intentBase: 0.05,
      intentPerEvidence: 0.075,
    });
    expect(OPINION).toMatchObject({
      beta: 0.3,
      epsilonSentiment: 0.6,
      epsilonIntent: 0.3,
      alpha: 0.6,
      kappa: 0.5,
      awareThreshold: 0.5,
    });
    expect(MEMORY).toMatchObject({
      exposures: 6,
      ownActions: 3,
      interactions: 5,
      summaryWords: 120,
      refreshEvery: 5,
    });
  });

  it("narratives, bands, verdict, quotes and PSM (§14–§18)", () => {
    expect(NARRATIVES).toMatchObject({ every: 4, maxNarratives: 5, maxRisks: 3 });
    expect(BAND).toEqual({ low: 0.1, high: 0.9 });
    expect(VERDICT).toMatchObject({
      noGoSentiment: -0.2,
      noGoNegShare: 0.4,
      noGoIntentDelta: -0.05,
      goSentiment: 0.15,
      goNegShare: 0.2,
      goIntentDelta: 0.05,
      redSegmentSentiment: -0.25,
    });
    expect(REPORT.minValidatedQuotes).toBe(10);
    expect(PSM).toEqual({ gridStep: 1, bootstrap: 200, minRespondents: 30 });
  });
});
