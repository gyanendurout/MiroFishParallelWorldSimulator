// lib/engine/rounds/feed.ts — Feed and Forum ranking for one agent's round exposure (ENGINE §8)
import { ENGAGEMENT_WEIGHTS, FEED } from "../constants";

const MINUTES_PER_HOUR = 60;
const SECONDS_PER_MINUTE = 60;
/** Per-author cap key of authorless posts (events and the narrator). */
const NARRATOR_KEY = "narrator";
const THREAD_ROOT_KINDS: ReadonlySet<string> = new Set(["post", "event", "seed"]);

export type EngagementCounts = {
  readonly likes: number;
  readonly replies: number;
  readonly reposts: number;
  readonly quotes: number;
};
export type CandidatePost = {
  readonly id: string;
  readonly seq: number;
  readonly round: number;
  readonly platform: "feed" | "forum";
  readonly kind: "seed" | "event" | "post" | "reply" | "repost" | "quote";
  readonly authorId: string | null;
  readonly authorSegmentId: string | null;
  readonly authorCommunities: readonly string[];
  readonly authorWeight: number;
  readonly communitySlug: string | null;
  readonly parentId: string | null;
  readonly rootId: string | null;
  readonly quotedId: string | null;
  readonly simMinute: number;
  readonly topics: readonly string[];
  readonly mentionsSubject: boolean;
  readonly brandMentions: readonly string[];
  readonly aboutSubject: boolean;
  readonly reachBoost: number;
  readonly targetSegments: readonly string[];
  /** This run's counts as of the start of the round (plan decision D10). */
  readonly counts: EngagementCounts;
};
export type FeedViewer = {
  readonly agentId: string;
  readonly segmentId: string | null;
  readonly communities: readonly string[];
  readonly interestTags: readonly string[];
  readonly follows: ReadonlySet<string>;
  readonly interactedWith: ReadonlySet<string>;
  readonly seenFeedPostIds: ReadonlySet<string>;
  readonly seenReplyIds: ReadonlySet<string>;
  readonly threadLastViewRound: ReadonlyMap<string, number>;
  readonly usesFeed: boolean;
  readonly usesForum: boolean;
};
export type ScoredPost = { readonly post: CandidatePost; readonly score: number };
export type ShownThread = {
  readonly root: CandidatePost;
  readonly score: number;
  readonly replies: readonly CandidatePost[];
};
export type Exposure = {
  readonly feed: readonly ScoredPost[];
  readonly threads: readonly ShownThread[];
  readonly subjectItemCount: number;
  readonly newItemCount: number;
};
/** `now = start_r` and the Feed recency half-life (`ctx.limits.feedHalfLifeHours`). */
export type RankClock = { readonly nowMinute: number; readonly halfLifeHours: number };

/** E = likes + 2·replies + 3·reposts + 3·quotes. */
export function engagementOf(c: EngagementCounts): number {
  const w = ENGAGEMENT_WEIGHTS;
  return w.like * c.likes + w.reply * c.replies + w.repost * c.reposts + w.quote * c.quotes;
}

/** Jaccard similarity; 0 when both sets are empty. */
export function jaccard(a: readonly string[], b: readonly string[]): number {
  const left = new Set(a);
  const right = new Set(b);
  const union = new Set([...left, ...right]).size;
  if (union === 0) return 0;
  return [...left].filter((x) => right.has(x)).length / union;
}

/** ENGINE §8.5. */
export function isSubjectItem(p: CandidatePost): boolean {
  return (
    p.mentionsSubject ||
    (p.kind === "event" && p.aboutSubject) ||
    p.brandMentions.includes("subject")
  );
}

function affinity(p: CandidatePost, v: FeedViewer): number {
  const w = FEED.affinity;
  const follows = p.authorId !== null && v.follows.has(p.authorId);
  const segment = p.authorSegmentId !== null && p.authorSegmentId === v.segmentId;
  const community = p.authorCommunities.some((c) => v.communities.includes(c));
  const interacted = p.authorId !== null && v.interactedWith.has(p.authorId);
  return (
    (follows ? w.follows : 0) +
    (segment ? w.segment : 0) +
    (community ? w.community : 0) +
    (interacted ? w.interacted : 0)
  );
}

const ageHours = (p: CandidatePost, nowMinute: number): number =>
  Math.max(0, (nowMinute - p.simMinute) / MINUTES_PER_HOUR);

function isTargeted(p: CandidatePost, v: FeedViewer): boolean {
  return (
    p.targetSegments.length === 0 ||
    (v.segmentId !== null && p.targetSegments.includes(v.segmentId))
  );
}

/** score = (0.35·R + 0.25·G + 0.25·A + 0.15·L)·boost; G normalised by this viewer's best candidate; age clamped at 0 (D17). */
export function scoreCandidates(
  v: FeedViewer,
  candidates: readonly CandidatePost[],
  clock: RankClock,
): ScoredPost[] {
  const raw = candidates.map((p) => Math.log1p(engagementOf(p.counts)) * p.authorWeight);
  const best = raw.reduce((m, x) => Math.max(m, x), 0);
  const w = FEED.weights;
  return candidates.map((p, i) => {
    const recency = 0.5 ** (ageHours(p, clock.nowMinute) / clock.halfLifeHours);
    const engagement = best === 0 ? 0 : (raw[i] ?? 0) / best;
    const relevance =
      FEED.relevance.subject * (p.mentionsSubject ? 1 : 0) +
      FEED.relevance.topics * jaccard(p.topics, v.interestTags);
    const boost = p.kind === "event" && isTargeted(p, v) ? p.reachBoost : 1;
    const base =
      w.recency * recency +
      w.engagement * engagement +
      w.affinity * affinity(p, v) +
      w.relevance * relevance;
    return { post: p, score: base * boost };
  });
}

const byScore = (a: ScoredPost, b: ScoredPost): number =>
  b.score - a.score || a.post.seq - b.post.seq;
const authorKey = (p: CandidatePost): string => p.authorId ?? NARRATOR_KEY;

type Pick = {
  readonly picked: readonly ScoredPost[];
  readonly perAuthor: ReadonlyMap<string, number>;
};

/** Takes up to `limit` items of `pool` (already sorted) not yet picked, at most 2 per author overall. */
function takeWithCap(state: Pick, pool: readonly ScoredPost[], limit: number): Pick {
  const ids = new Set(state.picked.map((x) => x.post.id));
  return pool.reduce<Pick>((s, item) => {
    const author = authorKey(item.post);
    const count = s.perAuthor.get(author) ?? 0;
    const full = s.picked.length - state.picked.length >= limit;
    if (full || ids.has(item.post.id) || count >= FEED.perAuthorCap) return s;
    return {
      picked: [...s.picked, item],
      perAuthor: new Map([...s.perAuthor, [author, count + 1]]),
    };
  }, state);
}

/** 4 best in-network + 4 best out-of-network, filled from the other pool, ≤ 2 per author, score desc then seq. */
export function composeFeed(scored: readonly ScoredPost[], v: FeedViewer): ScoredPost[] {
  const sorted = scored.toSorted(byScore);
  const followed = (s: ScoredPost): boolean =>
    s.post.authorId !== null && v.follows.has(s.post.authorId);
  const empty: Pick = { picked: [], perAuthor: new Map() };
  const inNetwork = takeWithCap(empty, sorted.filter(followed), FEED.inNetworkSlots);
  const outNetwork = takeWithCap(
    inNetwork,
    sorted.filter((s) => !followed(s)),
    FEED.size - FEED.inNetworkSlots,
  );
  const filled = takeWithCap(outNetwork, sorted, FEED.size - outNetwork.picked.length);
  return filled.picked.toSorted(byScore);
}

/** Feed posts ≤ 48 h old, not the viewer's own, not shown to the viewer before (ENGINE §8.1). */
export function feedCandidates(
  v: FeedViewer,
  visible: readonly CandidatePost[],
  nowMinute: number,
): CandidatePost[] {
  return visible.filter(
    (p) =>
      p.platform === "feed" &&
      nowMinute - p.simMinute <= FEED.maxAgeHours * MINUTES_PER_HOUR &&
      p.authorId !== v.agentId &&
      !v.seenFeedPostIds.has(p.id),
  );
}

/** hot = sign(v)·log10(max(|v|, 1)) + t_root/45000, v = likes + replies, t in seconds. */
export function hotScore(likes: number, replies: number, rootSimMinute: number): number {
  const votes = likes + replies;
  return (
    Math.sign(votes) * Math.log10(Math.max(Math.abs(votes), 1)) +
    (rootSimMinute * SECONDS_PER_MINUTE) / FEED.hotDivisorSeconds
  );
}

/** The newest reply and the most engaged other one (ties: seq). */
function pickReplies(replies: readonly CandidatePost[]): CandidatePost[] {
  const newest = replies.toSorted((a, b) => b.simMinute - a.simMinute || b.seq - a.seq)[0];
  if (!newest) return [];
  const engaged = replies
    .filter((r) => r.id !== newest.id)
    .toSorted((a, b) => engagementOf(b.counts) - engagementOf(a.counts) || a.seq - b.seq)[0];
  return engaged ? [newest, engaged] : [newest];
}

function repliesByRoot(visible: readonly CandidatePost[]): Map<string, CandidatePost[]> {
  const byRoot = new Map<string, CandidatePost[]>();
  for (const p of visible) {
    if (p.kind !== "reply" || p.rootId === null) continue;
    const list = byRoot.get(p.rootId);
    if (list) list.push(p);
    else byRoot.set(p.rootId, [p]);
  }
  return byRoot;
}

function isEligibleThread(
  root: CandidatePost,
  replies: readonly CandidatePost[],
  v: FeedViewer,
  nowMinute: number,
): boolean {
  if (root.platform !== "forum" || root.parentId !== null || !THREAD_ROOT_KINDS.has(root.kind))
    return false;
  if (root.communitySlug === null || !v.communities.includes(root.communitySlug)) return false;
  const alive =
    nowMinute - root.simMinute <= FEED.threadMaxAgeHours * MINUTES_PER_HOUR ||
    replies.some((r) => nowMinute - r.simMinute <= FEED.threadReplyWindowHours * MINUTES_PER_HOUR);
  const lastView = v.threadLastViewRound.get(root.id);
  // A reply of the last view's round was written after that view (turns are visible next round).
  return alive && (lastView === undefined || replies.some((r) => r.round >= lastView));
}

/** Top 5 threads in the viewer's communities (≤ 72 h old or replied to in 48 h; re-shown only with newer replies). */
export function rankThreads(
  v: FeedViewer,
  visible: readonly CandidatePost[],
  nowMinute: number,
): ShownThread[] {
  const replies = repliesByRoot(visible);
  return visible
    .filter((root) => isEligibleThread(root, replies.get(root.id) ?? [], v, nowMinute))
    .map((root) => ({
      root,
      score: hotScore(root.counts.likes, root.counts.replies, root.simMinute),
    }))
    .toSorted((a, b) => b.score - a.score || a.root.seq - b.root.seq)
    .slice(0, FEED.forumThreads)
    .map((t) => ({ ...t, replies: pickReplies(replies.get(t.root.id) ?? []) }));
}

/** One agent's round exposure (ENGINE §8): Feed if used, Forum if used, subject and new-item counts. */
export function buildExposure(
  v: FeedViewer,
  visible: readonly CandidatePost[],
  clock: RankClock,
): Exposure {
  const feed = v.usesFeed
    ? composeFeed(scoreCandidates(v, feedCandidates(v, visible, clock.nowMinute), clock), v)
    : [];
  const threads = v.usesForum ? rankThreads(v, visible, clock.nowMinute) : [];
  const items = [...feed.map((f) => f.post), ...threads.flatMap((t) => [t.root, ...t.replies])];
  const newThreads = threads.filter((t) => !v.threadLastViewRound.has(t.root.id)).length;
  const newReplies = threads
    .flatMap((t) => t.replies)
    .filter((r) => !v.seenReplyIds.has(r.id)).length;
  return {
    feed,
    threads,
    subjectItemCount: items.filter(isSubjectItem).length,
    newItemCount: feed.length + newThreads + newReplies,
  };
}
