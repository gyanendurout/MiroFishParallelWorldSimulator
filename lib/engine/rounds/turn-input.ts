// lib/engine/rounds/turn-input.ts
import type { AgentTurnMock } from "@/lib/ai/mock";
import { buildAgentTurnPrompt, renderTurnItem, type AgentTurnPromptInput } from "@/lib/ai/prompts/agent-turn";
import type { BuiltPrompt } from "@/lib/ai/prompts/shared";
import type { AgentRecord, AgentStateRecord, ExposureRecord, PostRecord, ReactionRecord } from "@/lib/db/repositories";
import type { AgentTurnContext, Platform } from "@/lib/engine/schemas";

import { sentimentWord } from "../agents/persona";
import { renderWorldBlock, splitPrefix } from "../agents/prefix";
import type { RunScope } from "../runs/scope";
import { estimateTokens } from "../text";
import type { ApplyTarget } from "./apply";
import { fitTurnBudget } from "./budget";
import type { CandidatePost, EngagementCounts, FeedViewer, RankClock } from "./feed";
import { countsThrough, groupBy, type RoundHistory } from "./load";
import { buildMemory, mentionPattern, type MemoryPost } from "./memory";
import { simLabel, type RoundWindow } from "./schedule";
import type { PrevState } from "./turn";
import { buildTurnView, buildViewer, exposureFromRow, interactionMap, targetOf, toCandidate } from "./view";

/** Read once per batch step and shared by its agents. */
export type BatchData = {
  readonly scope: RunScope; readonly round: number; readonly window: RoundWindow;
  /** The Feed ranking clock at the round start (ENGINE §8.2). */
  readonly clock: RankClock;
  /** Seed copies, this run's posts of rounds < r and round r's event posts. */
  readonly posts: ReadonlyMap<string, PostRecord>; readonly before: readonly PostRecord[];
  readonly candidates: ReadonlyMap<string, CandidatePost>; readonly counts: ReadonlyMap<string, EngagementCounts>;
  readonly exposuresNow: ReadonlyMap<string, ExposureRecord>; readonly exposuresBefore: ReadonlyMap<string, readonly ExposureRecord[]>;
  /** The batch members' states of rounds < r. */
  readonly statesBefore: ReadonlyMap<string, readonly AgentStateRecord[]>; readonly likes: ReadonlyMap<string, readonly ReactionRecord[]>;
  readonly follows: ReadonlyMap<string, readonly { readonly followeeId: string; readonly round: number; readonly simulated: boolean }[]>;
  readonly interactions: ReadonlyMap<string, ReadonlySet<string>>; readonly eventTitles: readonly string[];
};

export function batchData(input: { readonly scope: RunScope; readonly round: number; readonly window: RoundWindow; readonly halfLifeHours: number; readonly history: RoundHistory; readonly exposuresNow: readonly ExposureRecord[]; readonly statesBefore: readonly AgentStateRecord[] }): BatchData {
  const { scope, round, history } = input;
  const visible = [...history.seedPosts, ...history.runPosts.filter((p) => p.round < round || p.kind === "event")];
  const counts = countsThrough(history, round - 1);
  const look = { agents: scope.agentById, counts, events: new Map(history.events.map((e) => [e.id, e])) };
  const before = visible.filter((p) => p.round < round);
  return {
    scope, round, window: input.window, clock: { nowMinute: input.window.startMinute, halfLifeHours: input.halfLifeHours }, posts: new Map(visible.map((p) => [p.id, p])), before, candidates: new Map(visible.map((p) => [p.id, toCandidate(p, look)])), counts,
    exposuresNow: new Map(input.exposuresNow.map((e) => [e.agentId, e])), exposuresBefore: groupBy(history.exposures, (e) => e.agentId),
    statesBefore: groupBy(input.statesBefore, (s) => s.agentId), likes: groupBy(history.reactions, (r) => r.agentId),
    follows: groupBy(history.follows.map((f) => ({ followerId: f.followerId, followeeId: f.followeeId, round: f.round, simulated: f.runId !== null })), (f) => f.followerId),
    interactions: interactionMap({ posts: before, reactions: history.reactions, authorOf: new Map(visible.map((p) => [p.id, p.authorAgentId])) }),
    eventTitles: history.events.filter((e) => e.round === round).toSorted((a, b) => a.ordinal - b.ordinal).map((e) => e.title),
  };
}

export const intentLevel = (i: number): string => (i < 0.2 ? "low" : i < 0.4 ? "modest" : i < 0.6 ? "moderate" : i < 0.8 ? "high" : "very high");

/** D15 / D16: replies, quotes and reposts of the agent's posts and @mentions, rounds ≥ since, newest first. */
export function postsAddressing(input: { readonly agentId: string; readonly handle: string; readonly posts: readonly PostRecord[]; readonly since: number }): PostRecord[] {
  const authorOf = new Map(input.posts.map((p) => [p.id, p.authorAgentId]));
  const mention = mentionPattern(input.handle);
  return input.posts
    .filter((p) => p.authorAgentId !== input.agentId && p.round >= input.since && (authorOf.get(targetOf(p) ?? "") === input.agentId || mention.test(p.content)))
    .toSorted((a, b) => b.round - a.round || b.seq - a.seq);
}

export type TurnInput = {
  readonly prompt: BuiltPrompt<AgentTurnMock>; readonly turnCtx: AgentTurnContext; readonly prev: PrevState; readonly targets: ReadonlyMap<string, ApplyTarget>;
  readonly blocks: readonly [string, string]; readonly summary: string | null; readonly notes: readonly string[];
};

function memoryFor(data: BatchData, agent: AgentRecord) {
  const handleOf = (id: string | null): string | null => (id === null ? null : (data.scope.agentById.get(id)?.handle ?? null));
  const toMemory = (p: PostRecord): MemoryPost => ({ id: p.id, seq: p.seq, round: p.round, kind: p.kind, authorId: p.authorAgentId, authorHandle: handleOf(p.authorAgentId) ?? p.authorLabel, content: p.content, parentId: p.parentPostId, quotedId: p.quotedPostId });
  const states = data.statesBefore.get(agent.id) ?? [];
  const summary = states.toSorted((a, b) => b.round - a.round).find((s) => s.memorySummary !== null)?.memorySummary ?? null;
  const memory = buildMemory({
    agentId: agent.id, handle: agent.handle, posts: data.before.map(toMemory), exposures: data.exposuresBefore.get(agent.id) ?? [],
    likes: (data.likes.get(agent.id) ?? []).map((l) => ({ round: l.round, postId: l.postId })),
    follows: (data.follows.get(agent.id) ?? []).filter((f) => f.simulated).map((f) => ({ round: f.round, handle: handleOf(f.followeeId) ?? "@unknown" })), summary,
  });
  return { memory, summary, notes: states.toSorted((a, b) => a.round - b.round).flatMap((s) => s.memoryNote ?? []) };
}

function viewFor(data: BatchData, agent: AgentRecord, state: AgentStateRecord) {
  const viewer = buildViewer(agent, { follows: new Set((data.follows.get(agent.id) ?? []).map((f) => f.followeeId)), interactedWith: data.interactions.get(agent.id) ?? new Set(), exposures: data.exposuresBefore.get(agent.id) ?? [] });
  const row = data.exposuresNow.get(agent.id);
  const exposure = row ? exposureFromRow(row, data.candidates) : { feed: [], threads: [], subjectItemCount: 0, newItemCount: 0 };
  const addressing = postsAddressing({ agentId: agent.id, handle: agent.handle, posts: data.before.filter((p) => p.kind !== "seed"), since: state.lastActiveRound ?? 0 });
  return { viewer, exposure, view: buildTurnView({ viewer, exposure, clock: data.clock, posts: data.posts, agents: data.scope.agentById, counts: data.counts, addressing }) };
}

/** Block A re-rendered from the spec (G4 hand-off: never split on a marker the world brief could contain); block B is the rest of the stored prefix. */
export function cachedBlocks(spec: RunScope["spec"], systemPrompt: string): { readonly blockA: string; readonly blockB: string } {
  const blockA = renderWorldBlock(spec);
  const head = `${blockA}

`;
  return { blockA, blockB: systemPrompt.startsWith(head) ? systemPrompt.slice(head.length) : splitPrefix(systemPrompt)[1] };
}

const platformsOf = (v: Pick<FeedViewer, "usesFeed" | "usesForum">): Platform[] => {
  const used = [...(v.usesFeed ? (["feed"] as const) : []), ...(v.usesForum ? (["forum"] as const) : [])];
  return used.length > 0 ? used : ["feed"];
};

function promptBase(data: BatchData, agent: AgentRecord, state: AgentStateRecord, extra: { readonly repliesToMe: AgentTurnPromptInput["repliesToMe"]; readonly platformsUsed: readonly Platform[]; readonly exposedToSubject: boolean }): Omit<AgentTurnPromptInput, "memory" | "items"> {
  const spec = data.scope.spec;
  const { blockA, blockB } = cachedBlocks(spec, agent.systemPrompt);
  return {
    blockA, blockB, subject: spec.subject.name, clock: { simLabel: simLabel(data.window.startMinute), round: data.round, totalRounds: data.scope.run.totalRounds },
    state: { aware: state.aware, sentiment: state.sentiment, sentimentWord: sentimentWord(state.sentiment), intent: state.intent, intentWord: intentLevel(state.intent), stanceText: state.stanceText },
    worldVars: data.scope.run.worldVars, eventTitles: data.eventTitles, repliesToMe: extra.repliesToMe, communities: agent.attributes.communities,
    numbers: {
      activityTier: agent.activityTier, priceSensitivity: agent.attributes.priceSensitivity, previous: { awareness: state.awareness, sentiment: state.sentiment, intent: state.intent, confidence: state.confidence },
      baseline: { sentiment: agent.baseline.sentiment, intent: agent.baseline.intent }, exposedToSubject: extra.exposedToSubject, segmentConcerns: spec.segments.find((s) => s.id === agent.segmentId)?.concerns ?? [],
      interestTags: agent.attributes.interestTags, platformsUsed: extra.platformsUsed, community: agent.attributes.communities[0] ?? null,
    },
  };
}

/** ENGINE §9.2 + §11: the budget-fitted prompt with its mock context, Phase 1's AgentTurnContext and the apply targets for one agent. */
export function buildTurnInput(data: BatchData, agent: AgentRecord, state: AgentStateRecord): TurnInput {
  const spec = data.scope.spec;
  const { viewer, exposure, view } = viewFor(data, agent, state);
  const mem = memoryFor(data, agent);
  const platformsUsed = platformsOf(viewer);
  const exposedToSubject = exposure.subjectItemCount > 0;
  const base = promptBase(data, agent, state, { repliesToMe: view.repliesToMe, platformsUsed, exposedToSubject });
  const fixed = buildAgentTurnPrompt({ ...base, memory: { ...mem.memory, exposures: [], interactions: [] }, items: [] });
  const fit = fitTurnBudget({ fixedTokens: estimateTokens(base.blockA) + estimateTokens(base.blockB) + estimateTokens(fixed.prompt), items: view.items.map(renderTurnItem), gists: [...mem.memory.exposures], interactions: [...mem.memory.interactions] });
  const items = view.items.slice(0, fit.items.length);
  const kept = new Set([...items.map((i) => i.ref), ...view.repliesToMe.map((r) => r.ref)]);
  const turnCtx: AgentTurnContext = {
    selfAgentId: agent.id, ownHandle: agent.handle, shown: view.shown.filter((s) => kept.has(s.ref)), likedPostIds: new Set((data.likes.get(agent.id) ?? []).map((l) => l.postId)),
    followedAgentIds: viewer.follows, platformsUsed, communities: agent.attributes.communities, subjectTerms: [spec.subject.name, ...spec.subject.aliases],
    previous: { awareness: state.awareness }, exposedToSubject,
  };
  return {
    prompt: buildAgentTurnPrompt({ ...base, memory: { exposures: fit.gists, ownActions: mem.memory.ownActions, interactions: fit.interactions, summary: mem.memory.summary }, items }),
    turnCtx, prev: { awareness: state.awareness, sentiment: state.sentiment, intent: state.intent, stanceText: state.stanceText, confidence: state.confidence },
    targets: view.targets, blocks: [base.blockA, base.blockB], summary: mem.summary, notes: mem.notes,
  };
}
