/**
 * TEMPORARY fixtures (USE_FIXTURES=1; removed in T4.7.5). Ids start with `fx-` (PD-16). Deterministic: the same
 * call always returns the same world, so screenshots are stable.
 */
import type { Segment } from "@/lib/engine/schemas/population";
import type { WorldStats } from "@/lib/engine/schemas/world";

import type { AgentSummaryDto, WorldPageDto } from "./contract-stub";

const SEGMENT_DEFS = [
  ["club", "Club grinders", 0.32, 0.45, 0.58, 3, false],
  ["rec", "Weekend recreationals", 0.3, 0.1, 0.34, 4, false],
  ["value", "Value seekers", 0.22, -0.15, 0.22, 5, true],
  ["pros", "Pro-circuit followers", 0.16, 0.35, 0.4, 2, false],
] as const;
const FIRST_NAMES = ["Dana", "Lee", "Sam", "Priya", "Marcus", "Ines", "Tomás", "Hana", "Jo", "Wen"];
const LAST_NAMES = ["Ruiz", "Park", "Okafor", "Nair", "Bell", "Costa", "Ito", "Lindqvist", "Reyes"];
const REGIONS = ["Southeast US", "Pacific NW", "Midwest", "Northeast US", "Texas", "Ontario"];
const TIERS = ["nano", "nano", "nano", "micro", "nano", "macro"] as const;
const ACTIVITY = ["lurker", "occasional", "regular", "heavy"] as const;
const SKELETON_SEGMENT = {
  demographics: { ageRange: [24, 66], regions: ["Southeast US"], incomeBand: "middle" },
  psychographics: ["competitive", "gear-curious"],
  platforms: { feed: 0.6, forum: 0.4 },
  influencerShare: 0.05,
  interestTags: ["paddles", "tournaments"],
} as const;

function segments(): WorldPageDto["segments"] {
  return SEGMENT_DEFS.map(([id, name, share, sentiment, intent, price, isSkeptic], index) => ({
    id,
    name,
    share,
    description: `${name} follow the sport closely and compare every new paddle with what they own.`,
    ...SKELETON_SEGMENT,
    baseline: { awareness: 0.5 + index * 0.1, sentiment, intent },
    concerns: ["Price against my current paddle", "Durability of the foam core"],
    persuasionTriggers: ["Honest reviews from players I trust"],
    priceSensitivity: price,
    isSkeptic,
    colorSlot: index + 1,
    sampledCount: 0,
  })) as unknown as WorldPageDto["segments"];
}

function agent(index: number): AgentSummaryDto {
  const def = SEGMENT_DEFS[index % SEGMENT_DEFS.length] ?? SEGMENT_DEFS[0];
  const first = FIRST_NAMES[index % FIRST_NAMES.length] ?? "Dana";
  const last = LAST_NAMES[(index * 7) % LAST_NAMES.length] ?? "Ruiz";
  const sentiment = Math.round((def[3] + (((index * 37) % 21) - 10) / 40) * 100) / 100;
  const ocean = (shift: number) => ((index * shift) % 90) / 100 + 0.05;
  return {
    id: `fx-agt-${index}`,
    index,
    name: `${first} ${last}`,
    handle: `${first.toLowerCase()}${last.toLowerCase().slice(0, 3)}${index}`,
    segmentId: def[0],
    actorRole: null,
    activityTier: ACTIVITY[index % ACTIVITY.length] ?? "regular",
    influenceTier: TIERS[index % TIERS.length] ?? "nano",
    attributes: {
      segmentId: def[0],
      isSkeptic: def[6],
      age: 19 + ((index * 11) % 56),
      region: REGIONS[index % REGIONS.length] ?? "Midwest",
      incomeBand: "middle",
      experience: "intermediate",
      platforms: { feed: 0.3 + (index % 5) / 10, forum: 0.7 - (index % 5) / 10 },
      ocean: { o: ocean(3), c: ocean(5), e: ocean(7), a: ocean(11), n: ocean(13) },
      stubbornness: 0.3 + (index % 5) / 10,
      priceSensitivity: def[5],
      brandAffinity: {},
      communities: [],
      interestTags: ["paddles"],
      outDegreeTarget: 8,
    } as AgentSummaryDto["attributes"],
    persona: {
      bio: `${first} plays three times a week, reads the forum before every purchase and trusts coaches over ads.`,
      voice: { tone: "dry", verbosity: "medium", emoji: "rare", slang: ["dink"] },
      interests: ["spin", "tournaments"],
      changeMyMind: "A side-by-side test from someone at my level.",
      stanceText: "Curious, price-aware.",
    },
    baseline: {
      awareness: 0.6,
      sentiment,
      intent: Math.min(0.95, Math.max(0.02, def[4] + (((index * 13) % 15) - 7) / 100)),
      confidence: 0.5,
      stanceText: "Curious, price-aware.",
    },
    promptTokens: 900,
  } as AgentSummaryDto;
}

function stats(agents: readonly AgentSummaryDto[]): WorldStats {
  const tier = (name: string) => agents.filter((a) => a.influenceTier === name).length;
  return {
    agents: agents.length,
    actors: 6,
    bySegment: {},
    activityTiers: { lurker: 0, occasional: 0, regular: 0, heavy: 0 },
    influenceTiers: { nano: tier("nano"), micro: tier("micro"), macro: tier("macro") },
    ageSpan: [19, 74],
    regions: REGIONS.length,
    skepticShare: 0.22,
    baselineSentiment: { mean: 0.12, sd: 0.31 },
    baselineIntent: { mean: 0.3, sd: 0.2 },
    graph: {
      edges: agents.length * 8,
      meanOutDegree: 8,
      medianOutDegree: 7,
      maxInDegree: 31,
      inDegreeGini: 0.41,
      repairedIsolates: 0,
    },
    communityMembers: {},
    seedPosts: 12,
    promptTokens: { min: 700, median: 900, max: 1200 },
  };
}

export function worldPageFixture(worldId: string, size = 80): WorldPageDto {
  const agents = Array.from({ length: size }, (_, index) => agent(index));
  const base = segments();
  return {
    worldId,
    stats: stats(agents),
    segments: base.map((segment) => ({
      ...segment,
      sampledCount: agents.filter((a) => a.segmentId === segment.id).length,
    })),
    agents,
  };
}

export type { Segment };
