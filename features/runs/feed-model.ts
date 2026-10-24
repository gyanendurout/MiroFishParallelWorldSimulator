export type PostLike = Readonly<{
  id: string;
  seq: number;
  platform: string;
  parentPostId: string | null;
  rootPostId: string | null;
}>;
export type LogLine = Readonly<{
  seq: number;
  at: string;
  level: string;
  code: string;
  message: string;
  stepId: string | null;
  data: Readonly<Record<string, unknown>>;
}>;

export type FeedState<P extends PostLike = PostLike> = Readonly<{
  visible: readonly P[];
  pending: readonly P[];
  lastSeq: number;
  nextCursor: string | null;
}>;
export type FeedAction<P extends PostLike = PostLike> =
  | { type: "reset"; posts: readonly P[]; nextCursor: string | null }
  | { type: "received"; posts: readonly P[]; autoInsert: boolean }
  | { type: "showPending" }
  | { type: "olderLoaded"; posts: readonly P[]; nextCursor: string | null };
export type ThreadNode<P extends PostLike = PostLike> = Readonly<{
  post: P;
  replies: readonly ThreadNode<P>[];
  hidden: number;
}>;

export const INITIAL_FEED: FeedState = { visible: [], pending: [], lastSeq: 0, nextCursor: null };
const DEFAULT_LOG_CAP = 500;

const bySeqDesc = <P extends PostLike>(posts: readonly P[]): P[] => posts.toSorted((a, b) => b.seq - a.seq);
const maxSeq = (posts: readonly PostLike[], floor: number): number =>
  posts.reduce((max, p) => Math.max(max, p.seq), floor);

export function feedReducer<P extends PostLike>(state: FeedState<P>, action: FeedAction<P>): FeedState<P> {
  switch (action.type) {
    case "reset":
      return { visible: bySeqDesc(action.posts), pending: [], lastSeq: maxSeq(action.posts, 0), nextCursor: action.nextCursor };
    case "received": {
      const known = new Set([...state.visible, ...state.pending].map((p) => p.id));
      const fresh = bySeqDesc(action.posts.filter((p) => !known.has(p.id)));
      const lastSeq = maxSeq(action.posts, state.lastSeq);
      return action.autoInsert
        ? { ...state, visible: [...fresh, ...state.visible], lastSeq }
        : { ...state, pending: bySeqDesc([...fresh, ...state.pending]), lastSeq };
    }
    case "showPending":
      return { ...state, visible: bySeqDesc([...state.pending, ...state.visible]), pending: [] };
    case "olderLoaded": {
      const known = new Set(state.visible.map((p) => p.id));
      return {
        ...state,
        visible: [...state.visible, ...bySeqDesc(action.posts.filter((p) => !known.has(p.id)))],
        nextCursor: action.nextCursor,
      };
    }
  }
}

export function buildThreads<P extends PostLike>(posts: readonly P[]): ThreadNode<P>[] {
  const children = new Map<string, P[]>();
  for (const p of posts) {
    if (p.parentPostId) children.set(p.parentPostId, [...(children.get(p.parentPostId) ?? []), p]);
  }
  const grow = (p: P): ThreadNode<P> => ({
    post: p,
    hidden: 0,
    replies: (children.get(p.id) ?? []).toSorted((a, b) => a.seq - b.seq).map(grow),
  });
  return bySeqDesc(posts.filter((p) => !p.parentPostId)).map(grow);
}

const countAll = <P extends PostLike>(node: ThreadNode<P>): number =>
  node.replies.reduce((sum, reply) => sum + 1 + countAll(reply), 0);

export function trimDepth<P extends PostLike>(node: ThreadNode<P>, maxDepth: number, depth = 0): ThreadNode<P> {
  if (depth >= maxDepth) return { ...node, replies: [], hidden: countAll(node) };
  return { ...node, replies: node.replies.map((reply) => trimDepth(reply, maxDepth, depth + 1)) };
}

export function appendLog<L extends LogLine>(lines: readonly L[], incoming: readonly L[], cap = DEFAULT_LOG_CAP): L[] {
  const known = new Set(lines.map((line) => line.seq));
  return [...lines, ...incoming.filter((line) => !known.has(line.seq))]
    .toSorted((a, b) => a.seq - b.seq)
    .slice(-cap);
}

/** "round-07-batch-02" → "R07 B2"; other step ids keep their tail ("round-07-settle" → "R07 settle"). */
export function phaseLabel(stepId: string | null): string {
  if (!stepId) return "—";
  const batch = /^round-(\d+)-batch-(\d+)$/.exec(stepId);
  if (batch) return `R${batch[1]} B${Number(batch[2])}`;
  const round = /^round-(\d+)-(.+)$/.exec(stepId);
  return round ? `R${round[1]} ${round[2]}` : stepId;
}

export type FilterablePost = PostLike &
  Readonly<{
    round: number;
    sentiment: number;
    kind: string;
    author: Readonly<{ segmentId: string | null }> | Readonly<{ label: string }>;
  }>;
export type StreamFilters = Readonly<{
  segments: ReadonlySet<string>;
  rounds: readonly [number, number] | null;
  bins: ReadonlySet<number>;
  eventsOnly: boolean;
}>;

export const NO_FILTERS: StreamFilters = { segments: new Set(), rounds: null, bins: new Set(), eventsOnly: false };
const BIN_EDGES = [-0.6, -0.2, 0.2, 0.6] as const;

/** Index 0–4 of the ENGINE §13 sentiment bins (edges compared, not divided, so 0.2 lands in bin 3). */
export function sentimentBin(value: number): number {
  return BIN_EDGES.filter((edge) => value >= edge).length;
}

export const hasActiveFilters = (filters: StreamFilters): boolean =>
  filters.segments.size > 0 || filters.rounds !== null || filters.bins.size > 0 || filters.eventsOnly;

/** Segment chips, round range (inclusive), sentiment bins and Event reactions only; narrators and brands never match a segment. */
export function filterPosts<P extends FilterablePost>(
  posts: readonly P[],
  { segments, rounds, bins, eventsOnly }: StreamFilters,
): P[] {
  const eventIds = new Set(posts.filter((p) => p.kind === "event").map((p) => p.id));
  return posts.filter((p) => {
    const segmentId = "segmentId" in p.author ? p.author.segmentId : null;
    if (segments.size > 0 && (segmentId === null || !segments.has(segmentId))) return false;
    if (rounds && (p.round < rounds[0] || p.round > rounds[1])) return false;
    if (bins.size > 0 && !bins.has(sentimentBin(p.sentiment))) return false;
    return !eventsOnly || eventIds.has(p.id) || (p.rootPostId !== null && eventIds.has(p.rootPostId));
  });
}
