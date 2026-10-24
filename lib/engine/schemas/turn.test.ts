import { describe, expect, it } from "vitest";

import {
  ContentActionSchema,
  normalizeAgentTurn,
  normalizeMemorySummary,
  type AgentTurnContext,
  type AgentTurnLLM,
  type ContentAction,
} from "./turn";

const SELF = "0192f1b4-0000-7000-8000-000000000001";
const OTHER = "0192f1b4-0000-7000-8000-000000000002";
const FEED_POST = "0192f1b4-0000-7000-8000-0000000000a1";
const OWN_POST = "0192f1b4-0000-7000-8000-0000000000a2";
const FORUM_POST = "0192f1b4-0000-7000-8000-0000000000a3";

const ctx: AgentTurnContext = {
  selfAgentId: SELF,
  ownHandle: "@kim_44",
  shown: [
    {
      ref: "P1",
      postId: FEED_POST,
      authorAgentId: OTHER,
      authorHandle: "@lee_12",
      platform: "feed",
      community: null,
    },
    {
      ref: "P2",
      postId: OWN_POST,
      authorAgentId: SELF,
      authorHandle: "@kim_44",
      platform: "feed",
      community: null,
    },
    {
      ref: "T1",
      postId: FORUM_POST,
      authorAgentId: OTHER,
      authorHandle: "@lee_12",
      platform: "forum",
      community: "gear-talk",
    },
  ],
  likedPostIds: new Set(),
  followedAgentIds: new Set(),
  platformsUsed: ["feed", "forum"],
  communities: ["gear-talk"],
  subjectTerms: ["Kestrel Apex", "Apex"],
  previous: { awareness: 0.1 },
  exposedToSubject: false,
};

type RawAction = AgentTurnLLM["actions"][number];
const action = (overrides: Partial<RawAction>): RawAction => ({
  type: "post",
  platform: "feed",
  community: null,
  title: null,
  target: null,
  content: "Interesting launch.",
  sentiment: 0.2,
  topics: ["Gear"],
  mentionsSubject: null,
  ...overrides,
});
const turn = (actions: RawAction[], state: Partial<AgentTurnLLM["state"]> = {}): AgentTurnLLM => ({
  innerThought: "Thinking.",
  actions,
  state: {
    awareness: 0.9,
    sentiment: 0.1,
    intent: 0.3,
    stanceText: "Curious.",
    confidence: 0.5,
    evidence: 1,
    ...state,
  },
  memoryNote: "Saw a launch.",
});

describe("normalizeAgentTurn", () => {
  it("cuts a 400-character Feed post to at most 280 characters at a word boundary", () => {
    const long = "word ".repeat(80);

    const { turn: result } = normalizeAgentTurn(turn([action({ content: long })]), ctx);
    const post = result.actions[0] as ContentAction;

    expect(Array.from(post.content).length).toBeLessThanOrEqual(280);
    expect(post.content.endsWith("word")).toBe(true);
  });

  it("drops unknown refs and self-targeted actions", () => {
    const result = normalizeAgentTurn(
      turn([
        action({ type: "reply", target: "P9" }),
        action({ type: "like", target: "P2" }),
        action({ type: "reply", target: "P2" }),
      ]),
      ctx,
    );

    expect(result.turn.actions).toEqual([{ type: "none" }]);
    expect(result.dropped.map((d) => d.reason)).toEqual([
      "invalid_target",
      "self_target",
      "self_target",
    ]);
  });

  it("keeps the first three non-none actions", () => {
    const actions = [
      action({ type: "none" }),
      ...Array.from({ length: 5 }, (_, i) => action({ content: `Post ${i}` })),
    ];

    const result = normalizeAgentTurn(turn(actions), ctx);

    expect(result.turn.actions).toHaveLength(3);
    expect(result.dropped.filter((d) => d.reason === "too_many")).toHaveLength(2);
  });

  it("turns a Forum repost into a reply in the target's community", () => {
    const result = normalizeAgentTurn(
      turn([action({ type: "repost", target: "T1", content: "Agree with this." })]),
      ctx,
    );

    expect(result.turn.actions[0]).toMatchObject({
      type: "reply",
      platform: "forum",
      community: "gear-talk",
      targetPostId: FORUM_POST,
    });
  });

  it("maps likes and follows to ids and refuses duplicates", () => {
    const result = normalizeAgentTurn(
      turn([
        action({ type: "like", target: "p1" }),
        action({ type: "like", target: "P1" }),
        action({ type: "follow", target: "@lee_12" }),
      ]),
      ctx,
    );

    expect(result.turn.actions).toEqual([
      { type: "like", targetId: FEED_POST },
      { type: "follow", targetId: OTHER },
    ]);
    expect(result.dropped).toEqual([{ type: "like", reason: "duplicate" }]);
  });

  it("clamps the state and rounds evidence into -2..2", () => {
    const high = normalizeAgentTurn(
      turn([], { evidence: 3.7, sentiment: 4, intent: -1, confidence: 2 }),
      ctx,
    );
    const low = normalizeAgentTurn(turn([], { evidence: -9 }), ctx);
    const small = normalizeAgentTurn(turn([], { evidence: 0.4 }), ctx);

    expect(high.turn.state).toMatchObject({ evidence: 2, sentiment: 1, intent: 0, confidence: 1 });
    expect(low.turn.state.evidence).toBe(-2);
    expect(small.turn.state.evidence).toBe(0);
  });

  it("ignores the model's awareness unless the agent saw the subject or was already aware", () => {
    const unexposed = normalizeAgentTurn(turn([], { awareness: 0.9 }), ctx);
    const exposed = normalizeAgentTurn(turn([], { awareness: 0.9 }), {
      ...ctx,
      exposedToSubject: true,
    });

    expect(unexposed.turn.state.awareness).toBe(0.1);
    expect(exposed.turn.state.awareness).toBe(0.9);
  });

  it("detects subject mentions by word boundary and slugifies topics", () => {
    const result = normalizeAgentTurn(
      turn([
        action({ content: "The Apex looks solid", topics: ["Gear Talk", "gear talk", "Price"] }),
      ]),
      ctx,
    );

    expect(result.turn.actions[0]).toMatchObject({
      mentionsSubject: true,
      topics: ["gear-talk", "price"],
    });
  });

  it("falls back to the state sentiment and drops empty content", () => {
    const result = normalizeAgentTurn(
      turn([action({ sentiment: null }), action({ content: "   " })], { sentiment: -0.4 }),
      ctx,
    );

    expect(result.turn.actions).toEqual([expect.objectContaining({ sentiment: -0.4 })]);
    expect(result.dropped).toEqual([{ type: "post", reason: "empty_content" }]);
  });
});

describe("normalizeMemorySummary", () => {
  it("keeps at most 120 words", () => {
    expect(
      normalizeMemorySummary({ summary: "note ".repeat(200) }).summary.split(" "),
    ).toHaveLength(120);
  });
});

describe("normalizeAgentTurn repeats, placement and text", () => {
  it("drops a second reply to the same post", () => {
    const result = normalizeAgentTurn(
      turn([
        action({ type: "reply", target: "T1", content: "First." }),
        action({ type: "reply", target: "t1", content: "Again." }),
      ]),
      ctx,
    );

    expect(result.turn.actions).toHaveLength(1);
    expect(result.dropped).toEqual([{ type: "reply", reason: "duplicate" }]);
  });

  it("refuses to follow oneself or an agent already followed", () => {
    const result = normalizeAgentTurn(
      turn([
        action({ type: "follow", target: "@kim_44" }),
        action({ type: "follow", target: "@LEE_12" }),
      ]),
      { ...ctx, followedAgentIds: new Set([OTHER]) },
    );

    expect(result.turn.actions).toEqual([{ type: "none" }]);
    expect(result.dropped.map((d) => d.reason)).toEqual(["self_target", "duplicate"]);
  });

  it("posts only on platforms and in communities the agent uses", () => {
    const forumPost = action({ platform: "forum", community: "elsewhere" });

    const inCommunity = normalizeAgentTurn(turn([forumPost]), ctx).turn.actions[0];
    const feedOnly = normalizeAgentTurn(turn([forumPost]), { ...ctx, platformsUsed: ["feed"] }).turn
      .actions[0];
    const noCommunity = normalizeAgentTurn(turn([forumPost]), { ...ctx, communities: [] }).turn
      .actions[0];

    expect(inCommunity).toMatchObject({ platform: "forum", community: "gear-talk" });
    expect(feedOnly).toMatchObject({ platform: "feed" });
    expect(noCommunity).toMatchObject({ platform: "feed" });
    expect(noCommunity).not.toHaveProperty("community");
  });

  it("strips the agent's own @handle: prefix from content", () => {
    const result = normalizeAgentTurn(turn([action({ content: "@KIM_44: Hello there" })]), ctx);

    expect(result.turn.actions[0]).toMatchObject({ content: "Hello there" });
  });

  it("drops zero-width-only content and strips control characters", () => {
    const result = normalizeAgentTurn(
      turn([action({ content: "\u200B\u200B" }), action({ content: "\u0000Hi\u0007" })]),
      ctx,
    );

    expect(result.turn.actions).toEqual([expect.objectContaining({ content: "Hi" })]);
    expect(result.dropped).toEqual([{ type: "post", reason: "empty_content" }]);
  });
});

describe("Forum thread titles (addendum G12)", () => {
  it("keeps a cleaned title on Forum posts, derives one when it is missing and never sets one elsewhere", () => {
    const result = normalizeAgentTurn(
      turn([
        action({
          platform: "forum",
          community: "gear-talk",
          title: "  Grit   wear after a week ",
          content: "Mine lost grit in a week.",
        }),
        action({
          platform: "forum",
          content: "Is the Apex worth it? I keep going back and forth on the price.",
        }),
        action({ title: "ignored", content: "Feed posts have no title" }),
      ]),
      ctx,
    );

    expect(result.turn.actions.map((a) => ("title" in a ? a.title : "no title"))).toEqual([
      "Grit wear after a week",
      "Is the Apex worth it?",
      "no title",
    ]);
  });

  it("cuts a long title at a word boundary and gives replies no title", () => {
    const result = normalizeAgentTurn(
      turn([
        action({ platform: "forum", title: "word ".repeat(40), content: "Long title" }),
        action({ type: "reply", target: "T1", title: "Re: grit", content: "Same here" }),
      ]),
      ctx,
    );
    const [long, reply] = result.turn.actions;

    expect(long && "title" in long ? long.title?.length : 0).toBe(119);
    expect(reply).toMatchObject({ type: "reply", platform: "forum" });
    expect(reply).not.toHaveProperty("title");
  });

  it("gives a Forum post moved to the Feed no title, and the domain schema refuses a stray one", () => {
    const feedOnly = { ...ctx, platformsUsed: ["feed" as const] };
    const result = normalizeAgentTurn(
      turn([action({ platform: "forum", title: "Thread?", content: "Moved to the feed." })]),
      feedOnly,
    );

    expect(result.turn.actions[0]).toMatchObject({ platform: "feed" });
    expect(result.turn.actions[0]).not.toHaveProperty("title");
    expect(
      ContentActionSchema.safeParse({
        type: "reply",
        platform: "forum",
        title: "no",
        content: "x",
        sentiment: 0,
        topics: [],
        mentionsSubject: false,
      }).success,
    ).toBe(false);
  });
});

describe("follow-only shown items (thread replies, plan decision D15)", () => {
  const replyAuthor = "0192f1b4-0000-7000-8000-000000000003";
  const withReply: AgentTurnContext = {
    ...ctx,
    shown: [
      ...ctx.shown,
      {
        ref: "T1-r1",
        postId: "0192f1b4-0000-7000-8000-0000000000a4",
        authorAgentId: replyAuthor,
        authorHandle: "@ann_3",
        platform: "forum",
        community: "gear-talk",
        followOnly: true,
      },
    ],
  };

  it("lets the agent follow a thread reply's author but never like, reply to or quote the reply", () => {
    const result = normalizeAgentTurn(
      turn([
        action({ type: "follow", target: "@ann_3" }),
        action({ type: "like", target: "T1-r1" }),
        action({ type: "reply", target: "T1-r1", content: "Agreed" }),
      ]),
      withReply,
    );

    expect(result.turn.actions).toEqual([{ type: "follow", targetId: replyAuthor }]);
    expect(result.dropped).toEqual([
      { type: "like", reason: "invalid_target" },
      { type: "reply", reason: "invalid_target" },
    ]);
  });
});

describe("duplicate reshares (ENGINE §9.3 rule 3)", () => {
  it("drops a second repost or quote of the same target in one turn, keeps one of each type", () => {
    const result = normalizeAgentTurn(
      turn([
        action({ type: "repost", target: "P1", content: "" }),
        action({ type: "repost", target: "P1", content: "" }),
        action({ type: "quote", target: "P1", content: "Look at this" }),
      ]),
      ctx,
    );

    expect(result.turn.actions.map((a) => a.type)).toEqual(["repost", "quote"]);
    expect(result.dropped).toEqual([{ type: "repost", reason: "duplicate" }]);
  });
});
