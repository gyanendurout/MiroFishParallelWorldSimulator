import type { AgentStateRecord, PostRecord } from "@/lib/db/repositories";
import type { RoundMetrics } from "@/lib/engine/schemas";

import type { EngineContext } from "../context";
import { must } from "../guards";
import { canonicalJson, sha256Hex } from "../hash";

type Ref = (id: string | null) => string | null;

const stateFields = (s: AgentStateRecord, agent: number) => ({
  round: s.round, agent, awareness: s.awareness, sentiment: s.sentiment, intent: s.intent, confidence: s.confidence, stanceText: s.stanceText, aware: s.aware, evidence: s.evidence,
  llmAwareness: s.llmAwareness, llmSentiment: s.llmSentiment, llmIntent: s.llmIntent, fjSentiment: s.fjSentiment, fjIntent: s.fjIntent, shadowAwareness: s.shadowAwareness,
  shadowSentiment: s.shadowSentiment, shadowIntent: s.shadowIntent, active: s.active, exposed: s.exposed, lastActiveRound: s.lastActiveRound, activeTurns: s.activeTurns,
  turnStatus: s.turnStatus, innerThought: s.innerThought, memoryNote: s.memoryNote, memorySummary: s.memorySummary,
});

// counts.llmCalls is a ledger counter (a resumed round re-issues calls), so it stays out of the determinism digest.
const metricsRefs = (m: RoundMetrics, ref: Ref) => ({
  ...m, counts: { ...m.counts, llmCalls: 0 }, topPosts: m.topPosts.map((p) => ({ ...p, postId: ref(p.postId) })), cascades: { ...m.cascades, top: m.cascades.top.map((c) => ({ ...c, rootPostId: ref(c.rootPostId) })) },
});

function postFields(p: PostRecord, ref: Ref, agentRef: (id: string | null) => number | null, eventOrdinal: (id: string | null) => number | null) {
  return {
    seq: p.seq, round: p.round, simMinute: p.simMinute, platform: p.platform, kind: p.kind, community: p.communitySlug, author: agentRef(p.authorAgentId), authorLabel: p.authorLabel,
    segment: p.authorSegmentId, event: eventOrdinal(p.runEventId), parent: ref(p.parentPostId), root: ref(p.rootPostId), quoted: ref(p.quotedPostId), title: p.title, content: p.content,
    sentiment: p.sentiment, topics: p.topics, mentionsSubject: p.mentionsSubject, brandMentions: p.brandMentions, authorIntent: p.authorIntent, likes: p.likeCount, replies: p.replyCount,
    reposts: p.repostCount, quotes: p.quoteCount, exposures: p.exposureCount, engagement: p.engagement, hotScore: p.hotScore,
  };
}

async function runRows(ctx: EngineContext, runId: string) {
  const run = must(await ctx.repos.runs.findById(runId), "Run");
  const all = { fromRound: 0, toRound: run.totalRounds };
  const [agents, posts, reactions, exposures, states, rounds, events] = await Promise.all([
    ctx.repos.agents.listByWorld(run.worldId), ctx.repos.posts.listInRounds({ worldId: run.worldId, runId, ...all }), ctx.repos.posts.listReactions(runId, all), ctx.repos.posts.listExposures(runId, all),
    Promise.all(Array.from({ length: run.totalRounds + 1 }, (_, r) => ctx.repos.agentStates.listByRound(runId, r))), ctx.repos.runRounds.listRange(runId), ctx.repos.runEvents.listByGroup(run.runGroupId),
  ]);
  return { agents, posts, reactions, exposures, states: states.flat(), rounds, events };
}

/** DM §9 rule 5: the run's rows with ids replaced by agent index, post refs (S<seq> seed copies, R<seq> run posts) and event ordinal. */
export async function canonicalRunExport(ctx: EngineContext, runId: string) {
  const { agents, posts, reactions, exposures, states, rounds, events } = await runRows(ctx, runId);
  const refs = new Map(posts.map((p) => [p.id, `${p.kind === "seed" ? "S" : "R"}${p.seq}`] as const));
  const ref: Ref = (id) => (id === null ? null : (refs.get(id) ?? "?"));
  const index = new Map(agents.map((a) => [a.id, a.index]));
  const agentRef = (id: string | null): number | null => (id === null ? null : (index.get(id) ?? -1));
  const ordinal = new Map(events.map((e) => [e.id, e.ordinal]));
  const byRoundAgent = <T extends { round: number; agent: number | null }>(a: T, b: T): number => a.round - b.round || (a.agent ?? -1) - (b.agent ?? -1);
  return {
    posts: posts.map((p) => postFields(p, ref, agentRef, (id) => (id === null ? null : (ordinal.get(id) ?? -1)))),
    reactions: reactions.map((r) => ({ round: r.round, post: ref(r.postId), agent: agentRef(r.agentId), kind: r.kind })).toSorted((a, b) => byRoundAgent(a, b) || String(a.post).localeCompare(String(b.post))),
    exposures: exposures.map((e) => ({ round: e.round, agent: agentRef(e.agentId), posts: e.postIds.map(ref), threads: e.threadIds.map(ref), replies: e.seenReplyIds.map(ref), subjectExposed: e.subjectExposed, subjectItems: e.subjectItemCount, newItems: e.newItemCount })).toSorted(byRoundAgent),
    states: states.map((s) => stateFields(s, agentRef(s.agentId) ?? -1)).toSorted(byRoundAgent),
    metrics: rounds.map((r) => ({ round: r.round, status: r.status, metrics: r.metrics === null ? null : metricsRefs(r.metrics, ref) })),
  };
}

export async function runDigest(ctx: EngineContext, runId: string): Promise<string> {
  return sha256Hex(canonicalJson(await canonicalRunExport(ctx, runId)));
}
