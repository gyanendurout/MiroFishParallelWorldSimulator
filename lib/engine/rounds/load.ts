// lib/engine/rounds/load.ts
import type { AgentStateRecord, ExposureRecord, FollowRecord, PostRecord, ReactionRecord, RunEventRecord } from "@/lib/db/repositories";

import type { EngineContext } from "../context";
import type { MetricsPost, MetricsState } from "../metrics/round";
import type { RunScope } from "../runs/scope";
import { slugify } from "../text";
import { countEngagement, type CountablePost } from "./apply";
import type { EngagementCounts } from "./feed";

/** Rows a round step needs, re-read from the database every time (ARCHITECTURE §7.1 rule 1); run rows only. */
export type RoundHistory = {
  /** This run's seed copies (round 0). */
  readonly seedPosts: readonly PostRecord[];
  /** This run's posts of rounds 1..r (round-r rows: event posts at events time, plus earlier batches' posts during turns). */
  readonly runPosts: readonly PostRecord[];
  readonly reactions: readonly ReactionRecord[];      // rounds < r
  readonly follows: readonly FollowRecord[];          // initial graph ∪ this run's follows of rounds < r
  readonly exposures: readonly ExposureRecord[];      // rounds < r
  readonly prevStates: ReadonlyMap<string, AgentStateRecord>; // round r − 1
  readonly events: readonly RunEventRecord[];
};

export async function loadRoundHistory(ctx: EngineContext, scope: RunScope, round: number): Promise<RoundHistory> {
  const runId = scope.run.id;
  const before = { fromRound: 0, toRound: round - 1 };
  const [posts, reactions, follows, exposures, prev, events] = await Promise.all([
    ctx.repos.posts.listInRounds({ worldId: scope.world.id, runId, fromRound: 0, toRound: round }),
    ctx.repos.posts.listReactions(runId, before), ctx.repos.agents.listFollows(scope.world.id, runId), ctx.repos.posts.listExposures(runId, before),
    ctx.repos.agentStates.listByRound(runId, round - 1), ctx.repos.runEvents.listByGroup(scope.group.id),
  ]);
  return {
    seedPosts: posts.filter((p) => p.kind === "seed"), runPosts: posts.filter((p) => p.kind !== "seed"), reactions,
    follows: follows.filter((f) => f.runId === null || f.round < round), exposures, prevStates: new Map(prev.map((s) => [s.agentId, s])), events,
  };
}

/** A seed copy starts at its template's synthetic likes (`base_like_count`, D10). */
export const countable = (p: PostRecord): CountablePost => ({
  id: p.id, kind: p.kind, parentId: p.parentPostId, quotedId: p.quotedPostId, round: p.round, simMinute: p.simMinute, platform: p.platform, seedLikes: p.baseLikeCount,
});

/** D10: this run's rows of rounds ≤ throughRound, seed copies starting at their base likes. */
export function countsThrough(history: Pick<RoundHistory, "seedPosts" | "runPosts" | "reactions">, throughRound: number): Map<string, EngagementCounts> {
  return countEngagement({ posts: [...history.seedPosts, ...history.runPosts].map(countable), reactions: history.reactions, throughRound });
}

export function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  return rows.reduce((out, row) => out.set(key(row), [...(out.get(key(row)) ?? []), row]), new Map<string, T[]>());
}

type StateLike = Pick<AgentStateRecord, "agentId" | "awareness" | "sentiment" | "intent" | "shadowAwareness" | "shadowSentiment" | "shadowIntent"> & { readonly active?: boolean; readonly exposed?: boolean };
export const toMetricsState = (s: StateLike): MetricsState => ({
  agentId: s.agentId, awareness: s.awareness, sentiment: s.sentiment, intent: s.intent, shadowAwareness: s.shadowAwareness, shadowSentiment: s.shadowSentiment,
  shadowIntent: s.shadowIntent, active: s.active ?? false, exposed: s.exposed ?? false,
});
export const toMetricsPost = (p: PostRecord, engagement: number): MetricsPost => ({
  id: p.id, seq: p.seq, round: p.round, kind: p.kind, authorId: p.authorAgentId, parentId: p.parentPostId, quotedId: p.quotedPostId, engagement, brandMentions: p.brandMentions,
});
export const populationOf = (scope: RunScope) => scope.agents.filter((a) => a.actorRole === null).map((a) => ({ id: a.id, segmentId: a.segmentId ?? "none" }));
export const brandKeysOf = (scope: RunScope): string[] => ["subject", ...scope.spec.competitors.map((c) => slugify(c))];
