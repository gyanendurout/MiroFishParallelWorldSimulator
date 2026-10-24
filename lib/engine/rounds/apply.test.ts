// lib/engine/rounds/apply.test.ts
import { describe, expect, it } from "vitest";

import type { AgentTurn } from "@/lib/engine/schemas";
import { InternalError } from "@/lib/utils/errors";

import {
  agentPostSeq,
  applyTurn,
  countEngagement,
  eventPostSeq,
  forumHotScores,
  postTimes,
  recountScope,
  type ApplyTarget,
  type CountablePost,
} from "./apply";
import { hotScore } from "./feed";

const window = { round: 2, startMinute: 900, endMinute: 1260, hours: 6 };
const target = (over: Partial<ApplyTarget> & Pick<ApplyTarget, "id">): ApplyTarget => ({
  rootId: null,
  quotedId: null,
  simMinute: 600,
  platform: "feed",
  communitySlug: null,
  authorId: "a2",
  ...over,
});
const targets = new Map<string, ApplyTarget>([
  ["root", target({ id: "root", platform: "forum", communitySlug: "gear-talk" })],
  [
    "reply-1",
    target({
      id: "reply-1",
      rootId: "root",
      simMinute: 1000,
      platform: "forum",
      communitySlug: "gear-talk",
      authorId: "a3",
    }),
  ],
  ["orig", target({ id: "orig", simMinute: 700, authorId: "a4" })],
  ["share", target({ id: "share", quotedId: "orig", simMinute: 800, authorId: "a5" })],
]);
const turn: AgentTurn = {
  innerThought: "",
  memoryNote: "",
  state: {
    awareness: 0.6,
    sentiment: 0.2,
    intent: 0.3,
    stanceText: "ok",
    confidence: 0.5,
    evidence: 1,
  },
  actions: [
    {
      type: "reply",
      platform: "forum",
      community: "gear-talk",
      targetPostId: "reply-1",
      content: "Agree with the Leader Flagship take",
      sentiment: 0.2,
      topics: ["gear"],
      mentionsSubject: false,
    },
    {
      type: "repost",
      platform: "feed",
      targetPostId: "share",
      content: "",
      sentiment: 0.1,
      topics: [],
      mentionsSubject: true,
    },
    { type: "like", targetId: "orig" },
  ],
};
const input = {
  runId: "run",
  worldId: "world",
  runSeed: 42,
  round: 2,
  window,
  lastEventMinute: 900,
  agent: { id: "me", index: 5, segmentId: "IMP" },
  authorIntent: 0.3,
  turn,
  targets,
  competitors: ["Leader Flagship"],
};
const post = (over: Partial<CountablePost> & Pick<CountablePost, "id">): CountablePost => ({
  kind: "post",
  parentId: null,
  quotedId: null,
  round: 1,
  simMinute: 600,
  platform: "feed",
  seedLikes: 0,
  ...over,
});

describe("action application (ENGINE §12)", () => {
  it("numbers posts r·100000 + 1 + 4·i + a and events r·100000 + 90000 + ordinal", () => {
    expect(agentPostSeq(2, 5, 0)).toBe(200021);
    expect(agentPostSeq(2, 5, 2)).toBe(200023);
    expect(agentPostSeq(2, 6, 0)).toBe(200025);
    expect(eventPostSeq(3, 1)).toBe(390001);
  });

  it("sets reply root and parent ids, points a repost of a repost at the original and records likes", () => {
    const rows = applyTurn(input);
    expect(rows.posts[0]).toMatchObject({
      kind: "reply",
      parentPostId: "reply-1",
      rootPostId: "root",
      quotedPostId: null,
      platform: "forum",
      communitySlug: "gear-talk",
      seq: 200021,
      brandMentions: ["leader-flagship"],
      authorIntent: 0.3,
      authorSegmentId: "IMP",
      title: null,
    });
    expect(rows.posts[1]).toMatchObject({
      kind: "repost",
      quotedPostId: "orig",
      parentPostId: null,
      rootPostId: null,
      content: "",
      seq: 200022,
      brandMentions: ["subject"],
    });
    expect(rows.posts.every((p) => !("id" in p))).toBe(true);
    expect(rows.reactions).toEqual([
      { runId: "run", round: 2, postId: "orig", agentId: "me", kind: "like" },
    ]);
    expect(rows.follows).toEqual([]);
  });

  it("hangs a reply to a root under the root itself, and a quote of an original at the original", () => {
    const t: AgentTurn = {
      ...turn,
      actions: [
        {
          type: "reply",
          platform: "forum",
          targetPostId: "root",
          content: "Same",
          sentiment: 0,
          topics: [],
          mentionsSubject: false,
        },
        {
          type: "quote",
          platform: "feed",
          targetPostId: "orig",
          content: "Look",
          sentiment: 0,
          topics: [],
          mentionsSubject: false,
        },
        { type: "follow", targetId: "a4" },
      ],
    };
    const rows = applyTurn({ ...input, turn: t });
    expect(rows.posts.map((p) => [p.parentPostId, p.rootPostId, p.quotedPostId])).toEqual([
      ["root", "root", null],
      [null, null, "orig"],
    ]);
    expect(rows.follows).toEqual([
      {
        worldId: "world",
        runId: "run",
        followerId: "me",
        followeeId: "a4",
        origin: "simulated",
        round: 2,
      },
    ]);
  });

  it("stores the title of a new Forum thread (addendum G12)", () => {
    const forumTurn: AgentTurn = {
      ...turn,
      actions: [
        {
          type: "post",
          platform: "forum",
          community: "gear-talk",
          title: "Grit wear?",
          content: "Mine lost grit",
          sentiment: -0.2,
          topics: [],
          mentionsSubject: false,
        },
      ],
    };
    expect(applyTurn({ ...input, turn: forumTurn }).posts[0]).toMatchObject({
      kind: "post",
      platform: "forum",
      communitySlug: "gear-talk",
      title: "Grit wear?",
      parentPostId: null,
    });
  });

  it("writes nothing for a none turn", () => {
    expect(applyTurn({ ...input, turn: { ...turn, actions: [{ type: "none" }] } })).toEqual({
      posts: [],
      reactions: [],
      follows: [],
    });
  });

  it("times content actions inside the window, ascending, replies ≥ parent + 2", () => {
    const args = { runSeed: 42, round: 2, agentIndex: 5, window, lastEventMinute: 900 };
    const times = postTimes({ ...args, parents: [1000, null] });
    expect(times[0]).toBeGreaterThanOrEqual(1002);
    expect(times.every((t) => t >= 901 && t <= 1259)).toBe(true);
    expect(times).toEqual(times.toSorted((a, b) => a - b));
    expect(postTimes({ ...args, parents: [1000, null] })).toEqual(times);
  });

  it("keeps times ascending when a late parent pushes an early reply, and starts at start_r without events", () => {
    const args = { runSeed: 7, round: 2, agentIndex: 1, window, lastEventMinute: null };
    for (let seed = 0; seed < 30; seed++) {
      const times = postTimes({ ...args, runSeed: seed, parents: [null, 1250, null] });
      expect(times).toEqual(times.toSorted((a, b) => a - b));
      expect(times[1]).toBeGreaterThanOrEqual(1252);
      expect(times.every((t) => t >= 900 && t <= 1259)).toBe(true);
    }
  });

  it("counts this run's engagement from rows; a seed copy starts at its warm-up likes (D10)", () => {
    const posts = [
      post({ id: "s", kind: "seed", round: 0, simMinute: -600, seedLikes: 4 }),
      post({ id: "p", platform: "forum" }),
      post({ id: "r", kind: "reply", parentId: "p", round: 2, simMinute: 950, platform: "forum" }),
      post({ id: "q", kind: "quote", quotedId: "p", round: 2, simMinute: 960 }),
      post({ id: "x", kind: "repost", quotedId: "s", round: 3, simMinute: 1300 }),
    ];
    const reactions = [
      { postId: "p", round: 2 },
      { postId: "p", round: 2 },
      { postId: "s", round: 1 },
    ];
    const through2 = countEngagement({ posts, reactions, throughRound: 2 });
    expect(through2.get("p")).toEqual({ likes: 2, replies: 1, reposts: 0, quotes: 1 });
    expect(through2.get("s")).toEqual({ likes: 5, replies: 0, reposts: 0, quotes: 0 });
    expect(countEngagement({ posts, reactions, throughRound: 1 }).get("p")).toEqual({
      likes: 0,
      replies: 0,
      reposts: 0,
      quotes: 0,
    });
    expect(countEngagement({ posts, reactions, throughRound: 3 }).get("s")?.reposts).toBe(1);
  });

  it("recounts posts at most 72 h old or touched this round, seed copies included, and scores Forum roots", () => {
    const posts = [
      post({ id: "s", kind: "seed", round: 0, simMinute: -600 }),
      post({ id: "p", platform: "forum" }),
      post({ id: "o", simMinute: 610 }),
      post({ id: "l", simMinute: 620 }),
      post({ id: "r", kind: "reply", parentId: "p", round: 9, simMinute: 5000, platform: "forum" }),
    ];
    const reactions = [
      { postId: "l", round: 9 },
      { postId: "s", round: 9 },
    ];
    expect(recountScope({ posts, reactions, round: 9, nowMinute: 5040 })).toEqual([
      "s",
      "p",
      "l",
      "r",
    ]);
    const counts = countEngagement({ posts, reactions, throughRound: 9 });
    expect(forumHotScores({ posts, counts, ids: ["s", "p", "l", "r"] })).toEqual([
      { id: "p", hotScore: hotScore(0, 1, 600) },
    ]);
  });

  it("refuses a reply or reshare whose target is not among the turn's targets", () => {
    const stray: AgentTurn = {
      ...turn,
      actions: [
        {
          type: "reply",
          platform: "feed",
          targetPostId: "unknown",
          content: "Hm",
          sentiment: 0,
          topics: [],
          mentionsSubject: false,
        },
      ],
    };
    expect(() => applyTurn({ ...input, turn: stray })).toThrow(InternalError);
  });

  it("recounts posts shown this round even when they are old and untouched (exposure_count)", () => {
    const posts = [post({ id: "old", simMinute: 0 }), post({ id: "older", simMinute: 0 })];
    expect(
      recountScope({ posts, reactions: [], round: 9, nowMinute: 5040, shownIds: ["old"] }),
    ).toEqual(["old"]);
  });

  it("recounts idempotently: the same rows give the same counts twice", () => {
    const posts = [post({ id: "p" }), post({ id: "r", kind: "reply", parentId: "p", round: 2 })];
    const reactions = [{ postId: "p", round: 2 }];
    const once = countEngagement({ posts, reactions, throughRound: 2 });
    expect(countEngagement({ posts, reactions, throughRound: 2 })).toEqual(once);
  });
});
