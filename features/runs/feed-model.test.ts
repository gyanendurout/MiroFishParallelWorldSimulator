import { describe, expect, it } from "vitest";

import {
  appendLog,
  buildThreads,
  feedReducer,
  filterPosts,
  INITIAL_FEED,
  NO_FILTERS,
  phaseLabel,
  sentimentBin,
  trimDepth,
  type PostLike,
} from "./feed-model";

const post = (seq: number, extra: Partial<PostLike> = {}): PostLike => ({
  id: `p${seq}`,
  seq,
  platform: "feed",
  parentPostId: null,
  rootPostId: null,
  ...extra,
});

describe("feedReducer (UI P5: never steal the scroll position)", () => {
  const start = feedReducer(INITIAL_FEED, { type: "reset", posts: [post(3), post(2)], nextCursor: "c1" });

  it("inserts new posts at the top while following at the top", () => {
    const next = feedReducer(start, { type: "received", posts: [post(4)], autoInsert: true });

    expect(next.visible.map((p) => p.seq)).toEqual([4, 3, 2]);
    expect(next.lastSeq).toBe(4);
  });

  it("holds new posts behind the pill otherwise, and drops duplicates", () => {
    const next = feedReducer(start, { type: "received", posts: [post(5), post(4), post(3)], autoInsert: false });

    expect(next.visible.map((p) => p.seq)).toEqual([3, 2]);
    expect(next.pending.map((p) => p.seq)).toEqual([5, 4]);
    expect(feedReducer(next, { type: "showPending" }).visible.map((p) => p.seq)).toEqual([5, 4, 3, 2]);
  });

  it("appends older posts below", () => {
    const next = feedReducer(start, { type: "olderLoaded", posts: [post(1)], nextCursor: null });

    expect(next.visible.map((p) => p.seq)).toEqual([3, 2, 1]);
    expect(next.nextCursor).toBeNull();
  });
});

describe("threads (UI §5.4: depth 3 inline, then Continue thread)", () => {
  const forum = [
    post(1, { platform: "forum" }),
    post(2, { platform: "forum", parentPostId: "p1", rootPostId: "p1" }),
    post(3, { platform: "forum", parentPostId: "p2", rootPostId: "p1" }),
    post(4, { platform: "forum", parentPostId: "p3", rootPostId: "p1" }),
  ];

  it("nests replies under their parents in sequence order", () => {
    const [root] = buildThreads(forum);

    expect(root?.post.id).toBe("p1");
    expect(root?.replies[0]?.replies[0]?.post.id).toBe("p3");
  });

  it("cuts nesting at the depth limit and counts what is hidden", () => {
    const [root] = buildThreads(forum);
    const trimmed = root ? trimDepth(root, 2) : null;

    expect(trimmed?.replies[0]?.replies[0]?.replies).toEqual([]);
    expect(trimmed?.replies[0]?.replies[0]?.hidden).toBe(1);
  });
});

describe("log helpers", () => {
  it("appends log lines in order without duplicates, keeping the newest", () => {
    const line = (seq: number) => ({ seq, at: "2026-10-18T14:32:05Z", level: "info", code: "step.completed", message: `m${seq}`, stepId: null, data: {} });

    expect(appendLog([line(1), line(2)], [line(2), line(3)], 2).map((l) => l.seq)).toEqual([2, 3]);
  });

  it("writes step ids as phases", () => {
    expect(phaseLabel("round-07-batch-02")).toBe("R07 B2");
    expect(phaseLabel("round-07-settle")).toBe("R07 settle");
    expect(phaseLabel(null)).toBe("—");
  });
});

describe("sentimentBin (ENGINE §13: [−1, −0.6) [−0.6, −0.2) [−0.2, 0.2) [0.2, 0.6) [0.6, 1])", () => {
  it("puts each edge in the upper bin", () => {
    expect([-1, -0.6, -0.21, -0.2, 0.2, 0.59, 0.6, 1].map(sentimentBin)).toEqual([0, 1, 1, 2, 3, 3, 4, 4]);
  });
});

describe("filterPosts (UI §5.4 stream filters combine with AND)", () => {
  const posts = [
    { id: "a", seq: 1, platform: "feed", parentPostId: null, rootPostId: null, round: 1, sentiment: -0.5, kind: "post", author: { segmentId: "club" } },
    { id: "b", seq: 2, platform: "forum", parentPostId: null, rootPostId: null, round: 3, sentiment: 0.4, kind: "event", author: { label: "Brand" } },
    { id: "c", seq: 3, platform: "forum", parentPostId: "b", rootPostId: "b", round: 3, sentiment: 0.1, kind: "reply", author: { segmentId: "casual" } },
  ];

  it("combines filters with AND", () => {
    expect(filterPosts(posts, { segments: new Set(["club"]), rounds: [1, 2], bins: new Set([1]), eventsOnly: false }).map((p) => p.id)).toEqual(["a"]);
  });

  it("keeps event posts and the replies in their threads for Event reactions only", () => {
    expect(filterPosts(posts, { ...NO_FILTERS, eventsOnly: true }).map((p) => p.id)).toEqual(["b", "c"]);
  });
});
