// lib/engine/rounds/turn-input.test.ts
import { describe, expect, it } from "vitest";

import { postRecord } from "@/tests/helpers/records";

import { intentLevel, postsAddressing } from "./turn-input";

describe("turn inputs (ENGINE §9.2, D15)", () => {
  it("words intent like the prompt example (0.15 → low)", () => {
    expect([0.15, 0.3, 0.5, 0.7, 0.9].map(intentLevel)).toEqual(["low", "modest", "moderate", "high", "very high"]);
  });

  it("lists replies, quotes, reposts and @mentions to the agent since its last active round, newest first", () => {
    const mine = postRecord({ id: "m", seq: 100001, round: 1, authorAgentId: "me" });
    const posts = [
      mine,
      postRecord({ id: "old", seq: 100005, round: 1, kind: "reply", parentPostId: "m", authorAgentId: "x" }),
      postRecord({ id: "q", seq: 200001, round: 2, kind: "quote", quotedPostId: "m", authorAgentId: "y" }),
      postRecord({ id: "at", seq: 200009, round: 2, authorAgentId: "z", content: "hey @Me look" }),
      postRecord({ id: "self", seq: 200013, round: 2, kind: "reply", parentPostId: "m", authorAgentId: "me" }),
    ];
    expect(postsAddressing({ agentId: "me", handle: "@me", posts, since: 2 }).map((p) => p.id)).toEqual(["at", "q"]);
  });
});
