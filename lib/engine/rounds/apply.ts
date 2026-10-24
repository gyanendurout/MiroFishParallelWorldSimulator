// lib/engine/rounds/apply.ts — turn actions → rows, run engagement counts, recount scope (ENGINE §12)
import type { NewFollowRecord, NewPostRecord, NewReactionRecord } from "@/lib/db/repositories";
import type { AgentTurn, ContentAction } from "@/lib/engine/schemas";
import { InternalError } from "@/lib/utils/errors";

import { FEED } from "../constants";
import { createRng, streamKey } from "../random";
import { brandMentionsOf } from "./brands";
import { hotScore, type EngagementCounts } from "./feed";
import type { RoundWindow } from "./schedule";

const SEQ_PER_ROUND = 100_000;
const EVENT_SEQ_OFFSET = 90_000;
/** Seq slots per agent: actionIndex 0–2 plus one spare (ENGINE §12.1). */
const SEQ_SLOTS_PER_AGENT = 4;
/** A reply is at least two simulated minutes after its parent (ENGINE §6.4). */
const REPLY_GAP_MINUTES = 2;
const MINUTES_PER_HOUR = 60;

export type ApplyTarget = {
  readonly id: string;
  readonly rootId: string | null;
  readonly quotedId: string | null;
  readonly simMinute: number;
  readonly platform: "feed" | "forum";
  readonly communitySlug: string | null;
  readonly authorId: string | null;
};
type TurnAction = AgentTurn["actions"][number];
const isContent = (a: TurnAction): a is ContentAction =>
  a.type === "post" || a.type === "reply" || a.type === "repost" || a.type === "quote";

/** ENGINE §12.1: agent posts r·100000 + 1 + 4·agentIndex + actionIndex (actionIndex 0–2). */
export function agentPostSeq(round: number, agentIndex: number, actionIndex: number): number {
  return round * SEQ_PER_ROUND + 1 + SEQ_SLOTS_PER_AGENT * agentIndex + actionIndex;
}
/** ENGINE §12.1: event posts r·100000 + 90000 + ordinal. */
export function eventPostSeq(round: number, ordinal: number): number {
  return round * SEQ_PER_ROUND + EVENT_SEQ_OFFSET + ordinal;
}

export type PostTimesInput = {
  readonly runSeed: number;
  readonly round: number;
  readonly agentIndex: number;
  readonly window: RoundWindow;
  readonly lastEventMinute: number | null;
  /** Per content action in order: the parent's sim minute for a reply, else null. */
  readonly parents: readonly (number | null)[];
};

/**
 * D19 / ENGINE §6.4: one draw per content action from `round:{r}:agent:{i}:time` in
 * [lo, end_r − 1], lo = max(start_r, last event minute + 1); the agent's actions take the drawn
 * times in ascending order, a reply never before parent + 2, and the sequence stays ascending.
 */
export function postTimes(input: PostTimesInput): number[] {
  const rng = createRng(
    streamKey(input.runSeed, "round", input.round, "agent", input.agentIndex, "time"),
  );
  const lo = Math.max(input.window.startMinute, (input.lastEventMinute ?? -Infinity) + 1);
  const end = input.window.endMinute - 1;
  const drawn = input.parents
    .map(() => Math.min(end, lo + rng.int(0, Math.max(0, end - lo))))
    .toSorted((a, b) => a - b);
  return drawn.reduce<number[]>((times, t, k) => {
    const parent = input.parents[k] ?? null;
    const floor = Math.max(times.at(-1) ?? lo, parent === null ? lo : parent + REPLY_GAP_MINUTES);
    return [...times, Math.min(end, Math.max(t, floor))];
  }, []);
}

export type ApplyInput = {
  readonly runId: string;
  readonly worldId: string;
  readonly runSeed: number;
  readonly round: number;
  readonly window: RoundWindow;
  readonly lastEventMinute: number | null;
  readonly agent: {
    readonly id: string;
    readonly index: number;
    readonly segmentId: string | null;
  };
  /** The author's intent at the start of the round (posts.author_intent). */
  readonly authorIntent: number;
  readonly turn: AgentTurn;
  /** Shown items by post id (the normaliser only lets targets of this turn's view through). */
  readonly targets: ReadonlyMap<string, ApplyTarget>;
  readonly competitors: readonly string[];
};

/** ENGINE §12.2: a reply hangs under the target's root; a repost or quote always points at the original. */
function contentRow(
  input: ApplyInput,
  a: ContentAction,
  actionIndex: number,
  simMinute: number,
): NewPostRecord {
  const target = a.targetPostId ? input.targets.get(a.targetPostId) : undefined;
  // The normaliser only lets shown items through, and the view lists every one of them.
  if (a.targetPostId && !target)
    throw new InternalError("An action targets a post the turn did not show.");
  const isReply = a.type === "reply";
  const isReshare = a.type === "repost" || a.type === "quote";
  return {
    worldId: input.worldId,
    runId: input.runId,
    round: input.round,
    seq: agentPostSeq(input.round, input.agent.index, actionIndex),
    simMinute,
    platform: a.platform,
    kind: a.type,
    communitySlug: isReply ? (target?.communitySlug ?? null) : (a.community ?? null),
    authorAgentId: input.agent.id,
    authorSegmentId: input.agent.segmentId,
    content: a.content,
    sentiment: a.sentiment,
    topics: [...a.topics],
    mentionsSubject: a.mentionsSubject,
    brandMentions: brandMentionsOf({ ...a, competitors: input.competitors }),
    authorIntent: input.authorIntent,
    title: a.title ?? null,
    parentPostId: isReply ? (a.targetPostId ?? null) : null,
    rootPostId: isReply && target ? (target.rootId ?? target.id) : null,
    quotedPostId: isReshare ? (target?.quotedId ?? a.targetPostId ?? null) : null,
  };
}

export type AppliedRows = {
  readonly posts: NewPostRecord[];
  readonly reactions: NewReactionRecord[];
  readonly follows: NewFollowRecord[];
};

/** ENGINE §12.2: one agent's normalised actions → post, reaction and follow rows (ids come from the upserts). */
export function applyTurn(input: ApplyInput): AppliedRows {
  const indexed = input.turn.actions.map((a, actionIndex) => ({ a, actionIndex }));
  const content = indexed.flatMap(({ a, actionIndex }) =>
    isContent(a) ? [{ a, actionIndex }] : [],
  );
  const parents = content.map(({ a }) =>
    a.type === "reply" && a.targetPostId
      ? (input.targets.get(a.targetPostId)?.simMinute ?? null)
      : null,
  );
  const times = postTimes({ ...input, agentIndex: input.agent.index, parents });
  const { runId, round, worldId } = input;
  return {
    posts: content.map(({ a, actionIndex }, k) =>
      contentRow(input, a, actionIndex, times[k] ?? input.window.startMinute),
    ),
    reactions: indexed.flatMap(({ a }) =>
      a.type === "like"
        ? [{ runId, round, postId: a.targetId, agentId: input.agent.id, kind: "like" as const }]
        : [],
    ),
    follows: indexed.flatMap(({ a }) =>
      a.type === "follow"
        ? [
            {
              worldId,
              runId,
              followerId: input.agent.id,
              followeeId: a.targetId,
              origin: "simulated" as const,
              round,
            },
          ]
        : [],
    ),
  };
}

export type CountablePost = {
  readonly id: string;
  readonly kind: string;
  readonly parentId: string | null;
  readonly quotedId: string | null;
  readonly round: number;
  readonly simMinute: number;
  readonly platform: "feed" | "forum";
  /** A seed copy's warm-up likes (base_like_count); 0 for every other post. */
  readonly seedLikes: number;
};
type RoundReaction = { readonly postId: string; readonly round: number };

const ZERO: EngagementCounts = { likes: 0, replies: 0, reposts: 0, quotes: 0 };

/** This run's counts per post from rows of rounds ≤ throughRound (D10); a seed copy starts at its template's warm-up likes. */
export function countEngagement(input: {
  readonly posts: readonly CountablePost[];
  readonly reactions: readonly RoundReaction[];
  readonly throughRound: number;
}): Map<string, EngagementCounts> {
  // Local accumulator (CONVENTIONS §2): the map and its values are created here.
  const counts = new Map(input.posts.map((p) => [p.id, { ...ZERO, likes: p.seedLikes }]));
  const bump = (id: string | null, key: keyof EngagementCounts): void => {
    const c = id === null ? undefined : counts.get(id);
    if (c) c[key] += 1;
  };
  for (const r of input.reactions) if (r.round <= input.throughRound) bump(r.postId, "likes");
  for (const p of input.posts) {
    if (p.round > input.throughRound || p.kind === "seed") continue;
    if (p.kind === "reply") bump(p.parentId, "replies");
    if (p.kind === "repost") bump(p.quotedId, "reposts");
    if (p.kind === "quote") bump(p.quotedId, "quotes");
  }
  return counts;
}

/** ENGINE §12.3: posts created within 72 simulated hours or touched this round (replied, reshared, liked, shown); seed copies are run rows too. */
export function recountScope(input: {
  readonly posts: readonly CountablePost[];
  readonly reactions: readonly RoundReaction[];
  readonly round: number;
  readonly nowMinute: number;
  /** Posts, thread roots and replies shown in this round's exposures (their exposure_count moves). */
  readonly shownIds?: readonly string[];
}): string[] {
  const created = input.posts.filter((p) => p.round === input.round);
  const touched = new Set([
    ...created.flatMap((p) => [p.parentId, p.quotedId]),
    ...(input.shownIds ?? []),
    ...input.reactions.filter((r) => r.round === input.round).map((r) => r.postId),
  ]);
  return input.posts
    .filter(
      (p) =>
        input.nowMinute - p.simMinute <= FEED.threadMaxAgeHours * MINUTES_PER_HOUR ||
        p.round === input.round ||
        touched.has(p.id),
    )
    .map((p) => p.id);
}

/** ENGINE §8.3: hot scores of the Forum roots among the recounted posts, from the run's counts. */
export function forumHotScores(input: {
  readonly posts: readonly CountablePost[];
  readonly counts: ReadonlyMap<string, EngagementCounts>;
  readonly ids: readonly string[];
}): { id: string; hotScore: number }[] {
  const ids = new Set(input.ids);
  return input.posts
    .filter((p) => ids.has(p.id) && p.platform === "forum" && p.parentId === null)
    .map((p) => {
      const c = input.counts.get(p.id) ?? ZERO;
      return { id: p.id, hotScore: hotScore(c.likes, c.replies, p.simMinute) };
    });
}
