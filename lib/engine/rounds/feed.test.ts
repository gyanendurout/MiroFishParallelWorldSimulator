// lib/engine/rounds/feed.test.ts
import { describe, expect, it } from "vitest";

import { FEED } from "../constants";
import {
  buildExposure,
  composeFeed,
  feedCandidates,
  hotScore,
  scoreCandidates,
  type CandidatePost,
  type FeedViewer,
} from "./feed";

const HALF_LIFE = 12;
const AT_900 = { nowMinute: 900, halfLifeHours: HALF_LIFE };

const viewer: FeedViewer = {
  agentId: "v",
  segmentId: "IMP",
  communities: ["gear-talk"],
  interestTags: ["gear", "reviews"],
  follows: new Set(["a1"]),
  interactedWith: new Set(),
  seenFeedPostIds: new Set(),
  seenReplyIds: new Set(),
  threadLastViewRound: new Map(),
  usesFeed: true,
  usesForum: true,
};
const base: Omit<CandidatePost, "id" | "seq" | "authorId" | "authorWeight" | "simMinute"> = {
  round: 1,
  platform: "feed",
  kind: "post",
  authorSegmentId: null,
  authorCommunities: [],
  communitySlug: null,
  parentId: null,
  rootId: null,
  quotedId: null,
  topics: [],
  mentionsSubject: false,
  brandMentions: [],
  aboutSubject: false,
  reachBoost: 1,
  targetSegments: [],
  counts: { likes: 0, replies: 0, reposts: 0, quotes: 0 },
};
// Hand example at now = 900 (round 2 of launch-week), half-life 12 h:
// P1 followed, same segment, shared community, 5 h old, E = 3 + 2·1 = 5, nano, mentions the subject, topics [gear]:
//   R = 0.5^(5/12) = 0.749154, G = ln 6 / (2.5·ln 17) = 0.252966, A = 0.9, L = 0.6 + 0.4·½ = 0.8 → 0.670445
// P2 macro (infW 2.5), 1 h old, E = 10 + 3·2 = 16: R = 0.943874, G = 1, A = 0, L = 0 → 0.580356
// P3 narrator event (infW 2.0), 6 h old, E = 0, about the subject, reach boost 1.5: (0.35·0.707107 + 0.15·0.6)·1.5 → 0.506231
const p1: CandidatePost = {
  ...base,
  id: "p1",
  seq: 100001,
  authorId: "a1",
  authorSegmentId: "IMP",
  authorCommunities: ["gear-talk"],
  authorWeight: 1,
  simMinute: 600,
  topics: ["gear"],
  mentionsSubject: true,
  counts: { likes: 3, replies: 1, reposts: 0, quotes: 0 },
};
const p2: CandidatePost = {
  ...base,
  id: "p2",
  seq: 100005,
  authorId: "a2",
  authorSegmentId: "COMP",
  authorCommunities: ["deals"],
  authorWeight: 2.5,
  simMinute: 840,
  topics: ["deals"],
  counts: { likes: 10, replies: 0, reposts: 2, quotes: 0 },
};
const p3: CandidatePost = {
  ...base,
  id: "p3",
  seq: 190000,
  kind: "event",
  authorId: null,
  authorWeight: 2,
  simMinute: 540,
  mentionsSubject: true,
  aboutSubject: true,
  reachBoost: 1.5,
};
const scoresOf = (posts: CandidatePost[], v: FeedViewer = viewer, clock = AT_900) =>
  Object.fromEntries(scoreCandidates(v, posts, clock).map((s) => [s.post.id, s.score]));

describe("feed score (ENGINE §8.2)", () => {
  it("matches the hand-computed example", () => {
    const scores = scoresOf([p1, p2, p3]);
    expect(scores.p1).toBeCloseTo(0.670445, 6);
    expect(scores.p2).toBeCloseTo(0.580356, 6);
    expect(scores.p3).toBeCloseTo(0.506231, 6);
  });

  it("reads the recency half-life from the clock (FEED_HALF_LIFE_HOURS)", () => {
    // 6 h half-life: P2 is 1 h old → R = 0.5^(1/6) = 0.890899 → 0.35·0.890899 + 0.25 = 0.561815
    const scores = scoresOf([p1, p2, p3], viewer, { nowMinute: 900, halfLifeHours: 6 });
    expect(scores.p2).toBeCloseTo(0.561815, 6);
  });

  it("boosts an event only for its target segments and clamps future posts to age 0", () => {
    const targeted = { ...p3, targetSegments: ["COMP"] };
    // Not the viewer's segment: no boost → 0.35·0.707107 + 0.15·0.6 = 0.337487
    expect(scoresOf([targeted]).p3).toBeCloseTo(0.337487, 6);
    const future = { ...p2, simMinute: 960 };
    // R = 1, G = 1 (only candidate) → 0.35 + 0.25 = 0.6
    expect(scoresOf([future]).p2).toBeCloseTo(0.6, 12);
  });

  it("adds the earlier-interaction affinity (0.1)", () => {
    const v = { ...viewer, interactedWith: new Set(["a2"]) };
    // P2 gains A = 0.1 → +0.025
    expect(scoresOf([p1, p2, p3], v).p2).toBeCloseTo(0.580356 + 0.025, 6);
  });

  it("composes 4 in-network + 4 out-of-network with ≤ 2 per author", () => {
    const authors = ["a1", "a2", "a3"] as const;
    const many = authors.flatMap((author, a) =>
      Array.from({ length: a === 0 ? 5 : 3 }, (_, k) => ({
        ...base,
        id: `${author}-${k}`,
        seq: 200001 + a * 10 + k,
        authorId: author,
        authorWeight: author === "a2" ? 1.6 : 1,
        simMinute: 800 + k * 10,
        counts: { likes: k, replies: 0, reposts: 0, quotes: 0 },
      })),
    );
    expect(
      composeFeed(scoreCandidates(viewer, many, AT_900), viewer).map((s) => s.post.id),
    ).toEqual(["a1-4", "a1-3", "a2-2", "a3-2", "a2-1", "a3-1"]);
  });

  it("keeps 4 + 4 when both pools are deep, ordered by score then seq", () => {
    const followed = { ...viewer, follows: new Set(["f1", "f2", "f3"]) };
    const posts = Array.from({ length: 12 }, (_, k) => ({
      ...base,
      id: `x${k}`,
      seq: 400000 + k,
      authorId: k < 6 ? `f${(k % 3) + 1}` : `o${k}`,
      authorWeight: 1,
      simMinute: 850,
      counts: { likes: k, replies: 0, reposts: 0, quotes: 0 },
    }));
    const feed = composeFeed(scoreCandidates(followed, posts, AT_900), followed);
    const inNetwork = feed.filter((s) => followed.follows.has(s.post.authorId ?? ""));
    expect(feed).toHaveLength(FEED.size);
    expect(inNetwork).toHaveLength(FEED.inNetworkSlots);
    expect(feed.map((s) => s.score)).toEqual(feed.map((s) => s.score).toSorted((a, b) => b - a));
  });

  it("fills from the out-of-network pool when fewer than 4 followed posts exist", () => {
    const others = Array.from({ length: 8 }, (_, k) => ({
      ...base,
      id: `o${k}`,
      seq: 300000 + k,
      authorId: `x${k}`,
      authorWeight: 1,
      simMinute: 850,
    }));
    const feed = composeFeed(scoreCandidates(viewer, [p1, ...others], AT_900), viewer);
    expect(feed).toHaveLength(8);
    expect(feed.map((s) => s.post.id)).toContain("p1");
  });

  it("caps authorless (narrator) posts at 2 like any author", () => {
    const events = Array.from({ length: 4 }, (_, k) => ({ ...p3, id: `e${k}`, seq: 190000 + k }));
    expect(composeFeed(scoreCandidates(viewer, events, AT_900), viewer)).toHaveLength(2);
  });

  it("drops posts older than 48 h, own posts, forum posts and posts already shown", () => {
    const old = { ...p2, id: "old", simMinute: 900 - 48 * 60 - 1 };
    const edge = { ...p2, id: "edge", simMinute: 900 - 48 * 60 };
    const own = { ...p2, id: "own", authorId: "v" };
    const seen = { ...p2, id: "seen" };
    const forum = { ...p2, id: "forum", platform: "forum" as const };
    const v = { ...viewer, seenFeedPostIds: new Set(["seen"]) };
    expect(feedCandidates(v, [p1, old, edge, own, seen, forum], 900).map((p) => p.id)).toEqual([
      "p1",
      "edge",
    ]);
  });
});

describe("forum ranking (ENGINE §8.3)", () => {
  const forum = {
    ...base,
    platform: "forum" as const,
    communitySlug: "gear-talk",
    authorWeight: 1,
  };
  const root: CandidatePost = {
    ...forum,
    id: "t1",
    seq: 100009,
    authorId: "a5",
    simMinute: 600,
    counts: { likes: 4, replies: 2, reposts: 0, quotes: 0 },
  };
  const reply = (id: string, seq: number, simMinute: number, likes: number): CandidatePost => ({
    ...forum,
    id,
    seq,
    kind: "reply",
    authorId: `w-${id}`,
    parentId: "t1",
    rootId: "t1",
    simMinute,
    counts: { likes, replies: 0, reposts: 0, quotes: 0 },
  });
  const r1 = reply("r1", 100013, 700, 1);
  const r2 = reply("r2", 100017, 650, 5);
  const r3 = reply("r3", 100021, 620, 0);

  it("makes 10× the votes worth 12.5 hours", () => {
    expect(hotScore(10, 0, 1000)).toBeCloseTo(hotScore(1, 0, 1750), 12);
    expect(hotScore(0, 0, 540)).toBeCloseTo(0.72, 12);
    // v = 4 + 2 = 6 → log10 6 + 600·60/45000 = 0.778151 + 0.8
    expect(hotScore(4, 2, 600)).toBeCloseTo(1.578151, 6);
  });

  it("shows the newest and the most engaged reply and counts subject and new items", () => {
    const exposure = buildExposure(viewer, [root, r1, r2, r3, p1, p2, p3], AT_900);
    expect(exposure.feed.map((f) => f.post.id)).toEqual(["p1", "p2", "p3"]);
    expect(exposure.threads.map((t) => [t.root.id, t.replies.map((r) => r.id)])).toEqual([
      ["t1", ["r1", "r2"]],
    ]);
    expect(exposure.subjectItemCount).toBe(2);
    expect(exposure.newItemCount).toBe(6);
  });

  it("re-shows a thread only when it has replies newer than the last view", () => {
    const viewed = { ...viewer, threadLastViewRound: new Map([["t1", 2]]) };
    expect(buildExposure(viewed, [root, r1, r2, r3], AT_900).threads).toEqual([]);
    expect(buildExposure(viewed, [root, { ...r1, round: 2 }], AT_900).threads).toHaveLength(1);
  });

  it("keeps the top 5 threads of the viewer's communities by hot score", () => {
    const roots = Array.from({ length: 7 }, (_, k) => ({
      ...root,
      id: `t${k}`,
      seq: 500000 + k,
      simMinute: 600 + k,
    }));
    const elsewhere = { ...root, id: "other", seq: 1, communitySlug: "deals", simMinute: 899 };
    const threads = buildExposure(viewer, [...roots, elsewhere], AT_900).threads;
    expect(threads.map((t) => t.root.id)).toEqual(["t6", "t5", "t4", "t3", "t2"]);
  });

  it("drops threads older than 72 h unless replied to in the last 48 h", () => {
    const now = 600 + 72 * 60 + 1;
    const clock = { nowMinute: now, halfLifeHours: HALF_LIFE };
    expect(buildExposure(viewer, [root], clock).threads).toEqual([]);
    const fresh = reply("r9", 100099, now - 60, 0);
    expect(buildExposure(viewer, [root, fresh], clock).threads).toHaveLength(1);
  });

  it("skips the Feed or the Forum when the agent does not use it", () => {
    const exposure = buildExposure({ ...viewer, usesFeed: false }, [root, r1, p1], AT_900);
    expect([exposure.feed, exposure.threads.length]).toEqual([[], 1]);
    const noForum = buildExposure({ ...viewer, usesForum: false }, [root, r1, p1], AT_900);
    expect([noForum.feed.length, noForum.threads]).toEqual([1, []]);
  });
});
