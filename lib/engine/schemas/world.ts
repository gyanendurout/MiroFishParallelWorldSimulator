import { z } from "zod";

import { ACTIVITY_TIERS, INFLUENCE_TIERS } from "./enums";

const count = z.int().min(0);
const tierCounts = <T extends readonly [string, ...string[]]>(tiers: T) =>
  z.object(
    Object.fromEntries(tiers.map((tier) => [tier, count])) as Record<T[number], typeof count>,
  );

/** `worlds.stats` (DATA_MODEL.md section 5): diversity audit and graph statistics. */
export const WorldStatsSchema = z.object({
  agents: count,
  actors: count,
  bySegment: z.record(z.string(), count),
  activityTiers: tierCounts(ACTIVITY_TIERS),
  influenceTiers: tierCounts(INFLUENCE_TIERS),
  ageSpan: z.tuple([z.int(), z.int()]),
  regions: count,
  skepticShare: z.number().min(0).max(1),
  baselineSentiment: z.object({ mean: z.number(), sd: z.number().min(0) }),
  baselineIntent: z.object({ mean: z.number(), sd: z.number().min(0) }),
  graph: z.object({
    edges: count,
    meanOutDegree: z.number().min(0),
    medianOutDegree: z.number().min(0),
    maxInDegree: count,
    inDegreeGini: z.number().min(0).max(1),
    repairedIsolates: count,
  }),
  communityMembers: z.record(z.string(), count),
  seedPosts: count,
  promptTokens: z.object({ min: count, median: z.number().min(0), max: count }),
});
export type WorldStats = z.infer<typeof WorldStatsSchema>;
