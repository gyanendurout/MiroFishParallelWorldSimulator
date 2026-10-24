// lib/engine/rounds/view.test.ts
import { describe, expect, it } from "vitest";

import { agentRecord, exposureRecord, postRecord, reactionRecord } from "@/tests/helpers/records";

import {
  authorWeight,
  buildTurnView,
  buildViewer,
  exposureFromRow,
  exposureRow,
  interactionMap,
  mentionedAgents,
  toCandidate,
  type CandidateLookups,
} from "./view";

const me = agentRecord({ id: "a0", index: 0, handle: "@me" });
const ben = agentRecord({
  id: "a1",
  index: 1,
  handle: "@ben7",
  segmentId: "COMP",
  influenceTier: "micro",
});
const cara = agentRecord({ id: "a2", index: 2, handle: "@cara9" });
const brand = agentRecord({
  id: "a3",
  index: 3,
  handle: "@kestrel_official",
  segmentId: null,
  actorRole: "brand",
  influenceTier: "macro",
});
const agents = new Map([me, ben, cara, brand].map((a) => [a.id, a]));

const mine = postRecord({
  id: "m1",
  seq: 100001,
  authorAgentId: "a0",
  content: "Waiting for reviews",
  round: 1,
  simMinute: 560,
});
const bens = postRecord({
  id: "b1",
  seq: 100005,
  authorAgentId: "a1",
  round: 1,
  simMinute: 580,
  content: "Grit wears fast",
});
const reply = postRecord({
  id: "r1",
  seq: 100006,
  kind: "reply",
  authorAgentId: "a1",
  parentPostId: "m1",
  rootPostId: "m1",
  round: 1,
  simMinute: 590,
  content: "Same here",
  sentiment: -0.4,
});
const quote = postRecord({
  id: "q1",
  seq: 200001,
  kind: "quote",
  authorAgentId: "a0",
  quotedPostId: "b1",
  round: 2,
  simMinute: 900,
  content: "Not for me",
});
const shout = postRecord({
  id: "s1",
  seq: 200009,
  authorAgentId: "a2",
  round: 2,
  simMinute: 950,
  content: "@ME what do you think?",
  sentiment: 0.2,
});
const posts = [mine, bens, reply, quote, shout];
const authorOf = new Map(posts.map((p) => [p.id, p.authorAgentId]));
const CLOCK = { nowMinute: 1260, halfLifeHours: 12 };

describe("turn view (ENGINE §8–§9, plan decisions D15–D16)", () => {
  it("weights authors by tier, actor role and narrator", () => {
    expect([me, ben, brand].map(authorWeight)).toEqual([1, 1.6, 2]);
    expect(authorWeight(undefined)).toBe(2);
  });

  it("flags agents addressed since their last active round", () => {
    const lastActive = new Map([
      ["a0", 2],
      ["a1", 0],
      ["a2", 1],
    ]);
    const flagged = mentionedAgents({ posts, agents: [...agents.values()], lastActive, authorOf });
    // a0: @ME in round 2 (≥ 2); a1: quoted in round 2; a2: nobody addressed it.
    expect([...flagged].sort()).toEqual(["a0", "a1"]);
  });

  it("does not flag an agent addressed before its last active round, nor self-mentions", () => {
    const lastActive = new Map([["a0", 3]]);
    const self = postRecord({
      id: "x",
      seq: 1,
      authorAgentId: "a0",
      content: "@me again",
      round: 3,
    });
    const flagged = mentionedAgents({
      posts: [...posts, self],
      agents: [...agents.values()],
      lastActive,
      authorOf,
    });
    expect(flagged.has("a0")).toBe(false);
  });

  it("records interactions in both directions", () => {
    const map = interactionMap({
      posts,
      reactions: [reactionRecord({ postId: "m1", agentId: "a2" })],
      authorOf,
    });
    expect([...(map.get("a0") ?? [])].sort()).toEqual(["a1", "a2"]);
    expect([...(map.get("a2") ?? [])]).toEqual(["a0"]);
  });

  it("builds the viewer from earlier exposures", () => {
    const v = buildViewer(me, {
      follows: new Set(["a1"]),
      interactedWith: new Set(),
      exposures: [
        exposureRecord({
          agentId: "a0",
          round: 1,
          postIds: ["p1"],
          threadIds: ["t1"],
          seenReplyIds: ["x1"],
        }),
        exposureRecord({ agentId: "a0", round: 2, postIds: ["p2"], threadIds: ["t1"] }),
      ],
    });
    expect([...v.seenFeedPostIds]).toEqual(["p1", "p2"]);
    expect([...v.seenReplyIds]).toEqual(["x1"]);
    expect(v.threadLastViewRound.get("t1")).toBe(2);
    expect([v.usesFeed, v.usesForum]).toEqual([true, true]);
    const lurker = buildViewer(
      agentRecord({
        id: "a9",
        index: 9,
        attributes: { ...me.attributes, platforms: { feed: 0.1, forum: 0.15 } },
      }),
      { follows: new Set(), interactedWith: new Set(), exposures: [] },
    );
    expect([lurker.usesFeed, lurker.usesForum]).toEqual([false, true]);
  });

  it("merges Feed posts and threads by score into P/T refs, adds R refs, the normaliser's shown items and apply targets", () => {
    const fresh = postRecord({
      id: "f1",
      seq: 300001,
      round: 3,
      authorAgentId: "a1",
      simMinute: 1260,
      mentionsSubject: true,
      likeCount: 0,
      sentiment: 0.5,
    });
    const stale = postRecord({
      id: "f2",
      seq: 100009,
      round: 1,
      authorAgentId: "a2",
      authorSegmentId: "IMP",
      simMinute: 600,
    });
    // A run's copy of a world seed thread (materializeSeeds): feeds never read the templates.
    const root = postRecord({
      id: "t1",
      seq: 4,
      round: 0,
      originPostId: "tmpl-4",
      kind: "seed",
      platform: "forum",
      communitySlug: "gear-talk",
      authorAgentId: "a3",
      simMinute: 1100,
      content: "Thread",
      title: "Grit check",
    });
    const tReply = postRecord({
      id: "t1r",
      seq: 200002,
      kind: "reply",
      platform: "forum",
      communitySlug: "gear-talk",
      authorAgentId: "a2",
      parentPostId: "t1",
      rootPostId: "t1",
      round: 2,
      simMinute: 1150,
    });
    const all = new Map([fresh, stale, root, tReply, ...posts].map((p) => [p.id, p]));
    const look: CandidateLookups = {
      agents,
      counts: new Map([["f1", { likes: 6, replies: 2, reposts: 0, quotes: 0 }]]),
      events: new Map(),
    };
    const candidates = new Map([...all.values()].map((p) => [p.id, toCandidate(p, look)]));
    const row = exposureRecord({
      agentId: "a0",
      round: 3,
      postIds: ["f2", "f1"],
      threadIds: ["t1"],
      seenReplyIds: ["t1r"],
      subjectItemCount: 1,
    });
    const exposure = exposureFromRow(row, candidates);
    expect(exposureRow({ runId: "run", round: 3, agentId: "a0", exposure })).toMatchObject({
      postIds: ["f2", "f1"],
      threadIds: ["t1"],
      seenReplyIds: ["t1r"],
      subjectExposed: true,
    });
    const viewer = buildViewer(me, {
      follows: new Set(["a1"]),
      interactedWith: new Set(),
      exposures: [],
    });
    const view = buildTurnView({
      viewer,
      exposure,
      clock: CLOCK,
      posts: all,
      agents,
      counts: look.counts,
      addressing: [shout, reply],
    });
    // Hand scores at 1260: f1 0.35 + 0.25 + 0.25·0.7 + 0.15·0.6 = 0.865; t1 (2.67 h old,
    // shared community) 0.35·0.857 + 0.25·0.2 = 0.350; f2 (11 h, same segment and community) 0.285.
    expect(view.items.map((i) => [i.ref, i.handle, i.sentiment])).toEqual([
      ["P1", "@ben7", 0.5],
      ["T1", "@kestrel_official", 0],
      ["P2", "@cara9", 0],
    ]);
    expect(view.items[0]).toMatchObject({ likes: 6, replies: 2, simLabel: "Day 1 · 21:00" });
    expect(view.items[1]).toMatchObject({
      kind: "thread",
      title: "Grit check",
      shownReplies: [{ handle: "@cara9", simLabel: "Day 1 · 19:10", text: "post 200002" }],
    });
    expect(view.repliesToMe.map((r) => [r.ref, r.sentiment])).toEqual([
      ["R1", 0.2],
      ["R2", -0.4],
    ]);
    expect(view.shown.map((s) => [s.ref, s.postId, s.authorHandle])).toEqual([
      ["P1", "f1", "@ben7"],
      ["T1", "t1", "@kestrel_official"],
      ["P2", "f2", "@cara9"],
      ["R1", "s1", "@cara9"],
      ["R2", "r1", "@ben7"],
      ["T1-r1", "t1r", "@cara9"],
    ]);
    expect(view.shown.map((s) => s.followOnly === true)).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
    expect(view.shown[1]).toMatchObject({
      platform: "forum",
      community: "gear-talk",
      authorAgentId: "a3",
    });
    expect(view.targets.get("r1")).toEqual({
      id: "r1",
      rootId: "m1",
      quotedId: null,
      simMinute: 590,
      platform: "feed",
      communitySlug: null,
      authorId: "a1",
    });
    expect(view.targets.has("t1r")).toBe(false); // thread replies are context only (D15)
  });

  it("shows at most 8 items and 2 replies to the agent, and labels narrator posts", () => {
    const feed = Array.from({ length: 10 }, (_, k) =>
      postRecord({
        id: `n${k}`,
        seq: 500 + k,
        simMinute: 1200,
        authorLabel: k === 0 ? null : "Pickleball Daily",
      }),
    );
    const all = new Map(feed.map((p) => [p.id, p]));
    const look: CandidateLookups = { agents, counts: new Map(), events: new Map() };
    const exposure = {
      feed: feed.map((p) => ({ post: toCandidate(p, look), score: 0 })),
      threads: [],
      subjectItemCount: 0,
      newItemCount: 10,
    };
    const viewer = buildViewer(me, {
      follows: new Set(),
      interactedWith: new Set(),
      exposures: [],
    });
    const view = buildTurnView({
      viewer,
      exposure,
      clock: CLOCK,
      posts: all,
      agents,
      counts: look.counts,
      addressing: [shout, reply, mine],
    });
    expect(view.items).toHaveLength(8);
    expect(view.items[0]?.handle).toBe("Narrator");
    expect(view.items[1]?.handle).toBe("Pickleball Daily");
    expect(
      view.shown.filter((s) => s.ref.startsWith("P")).every((s) => s.authorHandle === null),
    ).toBe(true);
    expect(view.repliesToMe.map((r) => r.ref)).toEqual(["R1", "R2"]);
  });

  it("carries an event's reach, targeting and subject flag into its candidate", () => {
    const eventPost = postRecord({ id: "e1", seq: 290001, kind: "event", runEventId: "ev1" });
    const look: CandidateLookups = {
      agents,
      counts: new Map(),
      events: new Map([
        ["ev1", { aboutSubject: true, reachBoost: 2, targetSegments: ["IMP"] } as never],
      ]),
    };
    expect(toCandidate(eventPost, look)).toMatchObject({
      aboutSubject: true,
      reachBoost: 2,
      targetSegments: ["IMP"],
      authorWeight: 2,
      counts: { likes: 0, replies: 0, reposts: 0, quotes: 0 },
    });
  });
});
