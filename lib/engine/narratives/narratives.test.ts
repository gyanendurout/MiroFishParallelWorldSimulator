// lib/engine/narratives/narratives.test.ts
import { describe, expect, it } from "vitest";

import { narrativeGroups } from "@/lib/ai/mock/generators/analysis";

import { groupSizes, selectWindowPosts } from "./index";

describe("narratives (ENGINE §14)", () => {
  it("selects the 60 most engaged window posts plus 20 sampled others, ordered by seq", () => {
    const posts = Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, seq: 1000 + i, engagement: i % 7 === 0 ? 50 + i : i % 5 }));
    const picked = selectWindowPosts(posts, 42, 8);
    expect(picked).toHaveLength(80);
    expect(picked.map((p) => p.seq)).toEqual([...picked.map((p) => p.seq)].sort((a, b) => a - b));
    expect(picked.filter((p) => p.engagement >= 50)).toHaveLength(15);
    expect(selectWindowPosts(posts, 42, 8)).toEqual(picked);
  });

  it("keys the previous window's groups exactly like the mock's narrativeGroups (momentum input)", () => {
    const posts = [{ sentiment: 0.5, topics: ["price"] }, { sentiment: -0.4, topics: ["durability", "price"] }, { sentiment: 0, topics: [] }, { sentiment: 0.3, topics: ["price"] }];
    const mockKeys = narrativeGroups(posts.map((p, i) => ({ ref: `P${i + 1}`, engagement: 0, segmentId: null, ...p })));
    expect(groupSizes(posts)).toEqual(Object.fromEntries(mockKeys.map((g) => [g.key, g.posts.length])));
    expect(groupSizes(posts)).toEqual({ "positive:price": 2, "negative:durability": 1, "neutral:general": 1 });
  });
});
