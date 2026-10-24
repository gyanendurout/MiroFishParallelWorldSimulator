// lib/ai/prompts/seed-posts.test.ts
import { describe, expect, it } from "vitest";

import { buildSeedPostsPrompt } from "./seed-posts";

describe("seed-posts prompt", () => {
  it("writes one line per slot, keeps a non-public subject out and hands the mock its refs", async () => {
    const slots = [
      {
        ref: 1,
        author: "Maria Lopez (@maria42)",
        segment: "rec-players",
        tone: "upbeat",
        platform: "feed" as const,
        community: null,
        topic: "drills",
      },
      {
        ref: 2,
        author: "Ben Ito (@ben7)",
        segment: "league-regulars",
        tone: "dry",
        platform: "forum" as const,
        community: "court-talk",
        topic: "paddle-grip",
      },
    ];
    const p = buildSeedPostsPrompt({
      worldBrief: "A city pickleball scene.",
      subject: "Vector Pro",
      subjectIsPublic: false,
      slots,
    });
    expect(p.mock).toEqual({
      subjectName: "Vector Pro",
      subjectIsPublic: false,
      posts: [
        { ref: 1, platform: "feed", topics: ["drills"] },
        { ref: 2, platform: "forum", topics: ["paddle-grip"] },
      ],
    });
    expect(p.instructions[0]?.text).toContain("Do not mention Vector Pro");
    await expect(
      [p.instructions.map((b) => b.text).join("\n---\n"), p.prompt].join("\n===\n"),
    ).toMatchFileSnapshot("./__snapshots__/seed-posts.prompt.txt");
  });
});
