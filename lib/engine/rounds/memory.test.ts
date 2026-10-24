// lib/engine/rounds/memory.test.ts
import { describe, expect, it } from "vitest";

import { fitTurnBudget } from "./budget";
import { buildMemory, mentionPattern, refreshDue, type MemoryPost } from "./memory";

const post = (id: string, over: Partial<MemoryPost> = {}): MemoryPost => ({
  id,
  seq: Number(id.replace(/\D/g, "")) || 1,
  round: 1,
  kind: "post",
  authorId: "x",
  authorHandle: "@x",
  content: `content of ${id} `.repeat(20),
  parentId: null,
  quotedId: null,
  ...over,
});
const empty = { agentId: "me", handle: "@me", likes: [], follows: [], summary: null };

describe("memory (ENGINE §11)", () => {
  it("bounds exposures to 6, own actions to 3 and interactions to 5", () => {
    const posts = Array.from({ length: 12 }, (_, i) =>
      post(`p${i + 1}`, { round: Math.floor(i / 2) + 1 }),
    );
    const exposures = Array.from({ length: 6 }, (_, i) => ({
      round: i + 1,
      postIds: [`p${2 * i + 1}`, `p${2 * i + 2}`],
      threadIds: [],
      seenReplyIds: [],
    }));
    const mine = Array.from({ length: 5 }, (_, i) =>
      post(`m${i + 1}`, { authorId: "me", authorHandle: "@me", round: i + 1, seq: 100 + i }),
    );
    const replies = Array.from({ length: 7 }, (_, i) =>
      post(`r${i + 1}`, {
        kind: "reply",
        parentId: "m1",
        authorHandle: `@f${i}`,
        round: i + 1,
        seq: 200 + i,
      }),
    );
    const memory = buildMemory({
      ...empty,
      posts: [...posts, ...mine, ...replies],
      exposures,
      summary: "So far so good.",
    });
    expect(memory.exposures).toHaveLength(6);
    expect(memory.exposures[0]).toMatch(/^@x: content of p11/);
    const gistOf = (id: string): string =>
      `@x: ${`content of ${id} `.repeat(20).trim().slice(0, 100)}`;
    expect(memory.exposures).toEqual(["p11", "p12", "p9", "p10", "p7", "p8"].map(gistOf));
    expect(Array.from(memory.exposures[0] ?? "").length).toBeLessThanOrEqual(4 + 100);
    expect(memory.ownActions).toHaveLength(3);
    expect(memory.ownActions[0]).toMatch(/^You posted: "content of m5/);
    expect(memory.interactions).toHaveLength(5);
    expect(memory.interactions[0]).toMatch(/^@f6 replied: "/);
    expect(memory.summary).toBe("So far so good.");
  });

  it("de-duplicates exposures and skips posts it cannot find", () => {
    const exposures = [
      { round: 2, postIds: ["a", "gone"], threadIds: ["b"], seenReplyIds: [] },
      { round: 1, postIds: ["a"], threadIds: [], seenReplyIds: ["c"] },
    ];
    const memory = buildMemory({
      ...empty,
      posts: [post("a"), post("b"), post("c", { authorHandle: null })],
      exposures,
    });
    expect(memory.exposures.map((g) => g.split(":")[0])).toEqual(["@x", "@x", "narrator"]);
  });

  it("lists likes and follows among own actions, newest first", () => {
    const memory = buildMemory({
      ...empty,
      posts: [post("p1", { seq: 5 })],
      exposures: [],
      likes: [{ round: 3, postId: "p1" }],
      follows: [{ round: 4, handle: "@dee" }],
    });
    expect(memory.ownActions).toEqual(["You followed @dee", "You liked a post by @x"]);
  });

  it("notes quotes, reposts and @mentions of the agent, but not its own posts", () => {
    const posts = [
      post("m1", { authorId: "me", authorHandle: "@me" }),
      post("q1", { kind: "quote", quotedId: "m1", authorHandle: "@q", round: 3, seq: 3 }),
      post("s1", { kind: "repost", quotedId: "m1", authorHandle: "@s", round: 2, seq: 2 }),
      post("n1", { content: "hey @me look", authorHandle: "@n", round: 1, seq: 1 }),
      post("x1", { content: "hey @meg look", authorHandle: "@g", round: 1, seq: 0 }),
      post("own", { authorId: "me", content: "@me talking to myself", round: 4 }),
    ];
    const memory = buildMemory({ ...empty, posts, exposures: [] });
    expect(memory.interactions).toEqual([
      expect.stringMatching(/^@q quoted you: "/),
      expect.stringMatching(/^@s reposted: "/),
      '@n mentioned you: "hey @me look"',
    ]);
    expect(mentionPattern("@me").test("email@me")).toBe(false);
  });

  it("refreshes the summary at active turns 5 and 10, and later when a refresh was deferred", () => {
    expect(
      [4, 5, 6, 10].map((t) =>
        refreshDue({ activeTurns: t, summariesWritten: Math.floor((t - 1) / 5) }),
      ),
    ).toEqual([false, true, false, true]);
    expect(refreshDue({ activeTurns: 6, summariesWritten: 0 })).toBe(true);
    expect(refreshDue({ activeTurns: 5, summariesWritten: 1 })).toBe(false);
    expect(refreshDue({ activeTurns: 0, summariesWritten: 0 })).toBe(false);
  });
});

describe("fitTurnBudget (ENGINE §11)", () => {
  it("drops the lowest-ranked items, then the oldest gists, then interactions", () => {
    const item = "x".repeat(220); // 55 tokens
    // 1500 + 6·55 + 2·25 + 20 = 1900 → drop two items → 1790
    const out = fitTurnBudget({
      fixedTokens: 1500,
      items: Array.from({ length: 6 }, () => item),
      gists: ["g".repeat(100), "h".repeat(100)],
      interactions: ["i".repeat(80)],
    });
    expect([out.items.length, out.gists.length, out.interactions.length, out.tokens]).toEqual([
      4, 2, 1, 1790,
    ]);
    const tight = fitTurnBudget({
      fixedTokens: 1790,
      items: [item],
      gists: ["g".repeat(100)],
      interactions: ["i".repeat(80)],
    });
    expect([tight.items.length, tight.gists.length, tight.interactions.length]).toEqual([0, 0, 0]);
  });

  it("keeps the newest gist when only the oldest must go, and leaves a fitting prompt alone", () => {
    const out = fitTurnBudget({
      fixedTokens: 1785,
      items: [],
      gists: ["new".padEnd(40, "n"), "old".padEnd(40, "o")],
      interactions: [],
    });
    expect(out.gists).toEqual(["new".padEnd(40, "n")]);
    const fits = fitTurnBudget({
      fixedTokens: 10,
      items: ["a"],
      gists: ["b"],
      interactions: ["c"],
    });
    expect([fits.items, fits.gists, fits.interactions, fits.tokens]).toEqual([
      ["a"],
      ["b"],
      ["c"],
      13,
    ]);
  });
});
