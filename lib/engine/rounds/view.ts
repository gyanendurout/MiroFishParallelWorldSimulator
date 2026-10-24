// lib/engine/rounds/view.ts — one agent's turn inputs: candidates, viewer, merged items, refs and targets (ENGINE §8–§9)
import type { TurnPromptItem, TurnPromptReply } from "@/lib/ai/prompts/agent-turn";
import type {
  AgentRecord,
  ExposureRecord,
  NewExposureRecord,
  PostRecord,
  ReactionRecord,
  RunEventRecord,
} from "@/lib/db/repositories";
import type { ShownItem } from "@/lib/engine/schemas";

import {
  ACTOR_INFLUENCE_WEIGHT,
  INFLUENCE_WEIGHT,
  NARRATOR_INFLUENCE_WEIGHT,
  SAMPLING,
  TURN,
} from "../constants";
import type { ApplyTarget } from "./apply";
import {
  scoreCandidates,
  type CandidatePost,
  type EngagementCounts,
  type Exposure,
  type FeedViewer,
  type RankClock,
  type ShownThread,
} from "./feed";
import { simLabel } from "./schedule";

export const ZERO_COUNTS: EngagementCounts = { likes: 0, replies: 0, reposts: 0, quotes: 0 };
const NARRATOR_LABEL = "Narrator";
const UNKNOWN_HANDLE = "@unknown";

export type CandidateLookups = {
  readonly agents: ReadonlyMap<string, AgentRecord>;
  readonly counts: ReadonlyMap<string, EngagementCounts>;
  readonly events: ReadonlyMap<string, RunEventRecord>;
};

/** infW (ENGINE §8.2): population by influence tier, named actors by role, narrator events 2.0. */
export function authorWeight(
  author: Pick<AgentRecord, "actorRole" | "influenceTier"> | undefined,
): number {
  if (author === undefined) return NARRATOR_INFLUENCE_WEIGHT;
  return author.actorRole === null
    ? INFLUENCE_WEIGHT[author.influenceTier]
    : ACTOR_INFLUENCE_WEIGHT[author.actorRole];
}

/** A stored post as a ranking candidate; `counts` are this run's (D10). Feeds read run rows only (seed copies included). */
export function toCandidate(p: PostRecord, look: CandidateLookups): CandidatePost {
  const author = p.authorAgentId === null ? undefined : look.agents.get(p.authorAgentId);
  const event = p.runEventId === null ? undefined : look.events.get(p.runEventId);
  return {
    id: p.id,
    seq: p.seq,
    round: p.round,
    platform: p.platform,
    kind: p.kind,
    authorId: p.authorAgentId,
    authorSegmentId: p.authorSegmentId,
    authorCommunities: author?.attributes.communities ?? [],
    authorWeight: authorWeight(author),
    communitySlug: p.communitySlug,
    parentId: p.parentPostId,
    rootId: p.rootPostId,
    quotedId: p.quotedPostId,
    simMinute: p.simMinute,
    topics: p.topics,
    mentionsSubject: p.mentionsSubject,
    brandMentions: p.brandMentions,
    aboutSubject: event?.aboutSubject ?? false,
    reachBoost: event?.reachBoost ?? 1,
    targetSegments: event?.targetSegments ?? [],
    counts: look.counts.get(p.id) ?? ZERO_COUNTS,
  };
}

/** The post a reply, repost or quote addresses. */
export const targetOf = (p: PostRecord): string | null =>
  p.kind === "reply"
    ? p.parentPostId
    : p.kind === "repost" || p.kind === "quote"
      ? p.quotedPostId
      : null;
const handleTokens = (content: string): string[] =>
  (content.match(/@[A-Za-z0-9_]+/g) ?? []).map((t) => t.toLowerCase());

/** D16: m_i = someone replied to, quoted or reposted i's post, or wrote i's @handle, in rounds ≥ lastActiveRound_i (posts of rounds < r). */
export function mentionedAgents(input: {
  readonly posts: readonly PostRecord[];
  readonly agents: readonly AgentRecord[];
  readonly lastActive: ReadonlyMap<string, number>;
  readonly authorOf: ReadonlyMap<string, string | null>;
}): Set<string> {
  const byHandle = new Map(input.agents.map((a) => [a.handle.toLowerCase(), a.id]));
  const out = new Set<string>();
  for (const p of input.posts) {
    const target = targetOf(p);
    const addressed = [
      target === null ? null : (input.authorOf.get(target) ?? null),
      ...handleTokens(p.content).map((h) => byHandle.get(h) ?? null),
    ];
    for (const id of addressed)
      if (id !== null && id !== p.authorAgentId && p.round >= (input.lastActive.get(id) ?? 0))
        out.add(id);
  }
  return out;
}

/** ENGINE §8.2 "interacted earlier in this run": replies, quotes, reposts and likes, both directions. */
export function interactionMap(input: {
  readonly posts: readonly PostRecord[];
  readonly reactions: readonly ReactionRecord[];
  readonly authorOf: ReadonlyMap<string, string | null>;
}): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  const link = (a: string | null, b: string | null): void => {
    if (a === null || b === null || a === b) return;
    map.set(a, (map.get(a) ?? new Set()).add(b));
    map.set(b, (map.get(b) ?? new Set()).add(a));
  };
  for (const p of input.posts) {
    const target = targetOf(p);
    if (target !== null) link(p.authorAgentId, input.authorOf.get(target) ?? null);
  }
  for (const r of input.reactions) link(r.agentId, input.authorOf.get(r.postId) ?? null);
  return map;
}

export type ViewerHistory = {
  readonly follows: ReadonlySet<string>;
  readonly interactedWith: ReadonlySet<string>;
  /** This agent's exposures of earlier rounds. */
  readonly exposures: readonly ExposureRecord[];
};

export function buildViewer(agent: AgentRecord, history: ViewerHistory): FeedViewer {
  const lastView = new Map<string, number>();
  for (const e of history.exposures)
    for (const t of e.threadIds) lastView.set(t, Math.max(lastView.get(t) ?? 0, e.round));
  const { platforms, communities, interestTags } = agent.attributes;
  return {
    agentId: agent.id,
    segmentId: agent.segmentId,
    communities,
    interestTags,
    follows: history.follows,
    interactedWith: history.interactedWith,
    seenFeedPostIds: new Set(history.exposures.flatMap((e) => e.postIds)),
    seenReplyIds: new Set(history.exposures.flatMap((e) => e.seenReplyIds)),
    threadLastViewRound: lastView,
    usesFeed: platforms.feed >= SAMPLING.platformUseThreshold,
    usesForum: platforms.forum >= SAMPLING.platformUseThreshold,
  };
}

/** Stored exposure row (ENGINE §8.4). */
export function exposureRow(input: {
  readonly runId: string;
  readonly round: number;
  readonly agentId: string;
  readonly exposure: Exposure;
}): NewExposureRecord {
  const e = input.exposure;
  return {
    runId: input.runId,
    round: input.round,
    agentId: input.agentId,
    postIds: e.feed.map((f) => f.post.id),
    threadIds: e.threads.map((t) => t.root.id),
    seenReplyIds: e.threads.flatMap((t) => t.replies.map((r) => r.id)),
    subjectExposed: e.subjectItemCount > 0,
    subjectItemCount: e.subjectItemCount,
    newItemCount: e.newItemCount,
  };
}

/** Rebuilds an Exposure from its row (scores are recomputed by the consumer). */
export function exposureFromRow(
  row: ExposureRecord,
  candidates: ReadonlyMap<string, CandidatePost>,
): Exposure {
  const known = (ids: readonly string[]): CandidatePost[] =>
    ids.flatMap((id) => {
      const c = candidates.get(id);
      return c === undefined ? [] : [c];
    });
  const replies = known(row.seenReplyIds);
  const threads: ShownThread[] = known(row.threadIds).map((root) => ({
    root,
    score: 0,
    replies: replies.filter((r) => r.rootId === root.id),
  }));
  return {
    feed: known(row.postIds).map((post) => ({ post, score: 0 })),
    threads,
    subjectItemCount: row.subjectItemCount,
    newItemCount: row.newItemCount,
  };
}

export type TurnView = {
  readonly items: readonly TurnPromptItem[];
  readonly repliesToMe: readonly TurnPromptReply[];
  /** The normaliser's refs (Phase 1 `ShownItem`, T1.2c): P/T items in prompt order, then R1–R2. */
  readonly shown: readonly ShownItem[];
  /** What `applyTurn` needs about every targetable post, by post id (thread replies are context only, D15). */
  readonly targets: ReadonlyMap<string, ApplyTarget>;
};
export type ViewInput = {
  readonly viewer: FeedViewer;
  readonly exposure: Exposure;
  readonly clock: RankClock;
  readonly posts: ReadonlyMap<string, PostRecord>;
  readonly agents: ReadonlyMap<string, AgentRecord>;
  readonly counts: ReadonlyMap<string, EngagementCounts>;
  /** Posts addressing the agent since its last active round, newest first (D15). */
  readonly addressing: readonly PostRecord[];
};
type Entry = { readonly post: PostRecord; readonly ref: string };

const applyTarget = (p: PostRecord): ApplyTarget => ({
  id: p.id,
  rootId: p.rootPostId,
  quotedId: p.quotedPostId,
  simMinute: p.simMinute,
  platform: p.platform,
  communitySlug: p.communitySlug,
  authorId: p.authorAgentId,
});

/** P1, P2 … for Feed posts and T1, T2 … for thread roots, in merged order. */
function numberRefs(picked: readonly PostRecord[], isThread: (id: string) => boolean): Entry[] {
  return picked.reduce<{ readonly list: readonly Entry[]; readonly p: number; readonly t: number }>(
    (acc, post) => {
      const thread = isThread(post.id);
      const p = acc.p + (thread ? 0 : 1);
      const t = acc.t + (thread ? 1 : 0);
      return { list: [...acc.list, { post, ref: thread ? `T${t}` : `P${p}` }], p, t };
    },
    { list: [], p: 0, t: 0 },
  ).list as Entry[];
}

function handleFor(agents: ReadonlyMap<string, AgentRecord>, p: PostRecord): string {
  return p.authorAgentId === null
    ? (p.authorLabel ?? NARRATOR_LABEL)
    : (agents.get(p.authorAgentId)?.handle ?? UNKNOWN_HANDLE);
}

/** D15: Feed posts and thread roots scored with the §8.2 formula over their union, ≤ 8, ties by seq. */
function mergedEntries(input: ViewInput, threadOf: ReadonlyMap<string, ShownThread>): Entry[] {
  const pool = [
    ...input.exposure.feed.map((f) => f.post),
    ...input.exposure.threads.map((t) => t.root),
  ];
  const picked = scoreCandidates(input.viewer, pool, input.clock)
    .toSorted((a, b) => b.score - a.score || a.post.seq - b.post.seq)
    .slice(0, TURN.maxShownItems)
    .flatMap(({ post }) => {
      const record = input.posts.get(post.id);
      return record === undefined ? [] : [record];
    });
  return numberRefs(picked, (id) => threadOf.has(id));
}

function promptItem(
  input: ViewInput,
  thread: ShownThread | undefined,
  entry: Entry,
): TurnPromptItem {
  const p = entry.post;
  const counts = input.counts.get(p.id) ?? ZERO_COUNTS;
  const replies = (thread?.replies ?? []).flatMap((r) => {
    const record = input.posts.get(r.id);
    return record === undefined ? [] : [record];
  });
  return {
    ref: entry.ref,
    kind: thread ? "thread" : "post",
    handle: handleFor(input.agents, p),
    simLabel: simLabel(p.simMinute),
    likes: counts.likes,
    replies: counts.replies,
    community: p.communitySlug,
    title: p.title,
    text: p.content,
    sentiment: p.sentiment,
    shownReplies: replies.map((r) => ({
      handle: handleFor(input.agents, r),
      simLabel: simLabel(r.simMinute),
      text: r.content,
    })),
  };
}

function shownItem(input: ViewInput, { post: p, ref }: Entry, followOnly: boolean): ShownItem {
  return {
    ref,
    postId: p.id,
    authorAgentId: p.authorAgentId,
    authorHandle: p.authorAgentId === null ? null : handleFor(input.agents, p),
    platform: p.platform,
    community: p.communitySlug,
    ...(followOnly ? { followOnly } : {}),
  };
}

/** Replies shown inside threads ("T1-r1"): their authors can be followed, the replies are context only (D15). */
function threadReplyEntries(
  input: ViewInput,
  entries: readonly Entry[],
  threadOf: ReadonlyMap<string, ShownThread>,
): Entry[] {
  return entries.flatMap((e) =>
    (threadOf.get(e.post.id)?.replies ?? []).flatMap((r, k) => {
      const post = input.posts.get(r.id);
      return post === undefined ? [] : [{ post, ref: `${e.ref}-r${k + 1}` }];
    }),
  );
}

/** One agent's turn view: prompt items (P/T), replies to it (R1–R2), the normaliser's shown items and apply targets. */
export function buildTurnView(input: ViewInput): TurnView {
  const threadOf = new Map(input.exposure.threads.map((t) => [t.root.id, t]));
  const entries = mergedEntries(input, threadOf);
  const addressing = input.addressing
    .slice(0, TURN.maxRepliesToMe)
    .map((post, k): Entry => ({ post, ref: `R${k + 1}` }));
  const all = [...entries, ...addressing];
  return {
    items: entries.map((e) => promptItem(input, threadOf.get(e.post.id), e)),
    repliesToMe: addressing.map(({ post: p, ref }) => ({
      ref,
      handle: handleFor(input.agents, p),
      simLabel: simLabel(p.simMinute),
      text: p.content,
      sentiment: p.sentiment,
    })),
    shown: [
      ...all.map((e) => shownItem(input, e, false)),
      ...threadReplyEntries(input, entries, threadOf).map((e) => shownItem(input, e, true)),
    ],
    targets: new Map(all.map(({ post }) => [post.id, applyTarget(post)])),
  };
}
