// lib/engine/social-graph/seed-posts.test.ts
import { describe, expect, it } from "vitest";

import { sampleWorldAgents } from "@/lib/engine/agents/sample";
import { testSpec } from "@/tests/helpers/spec-fixture";

import { completeSeedPosts, planSeedPosts, resolveHandles, seedPostCount } from "./seed-posts";

const spec = testSpec();
const population = sampleWorldAgents({
  spec,
  n: 60,
  worldSeed: 7,
  indices: Array.from({ length: 60 }, (_, i) => i),
});

describe("seed posts (ENGINE §5.4)", () => {
  it("plans K = clamp(round(0.25·N), 10, 75) posts the day before Day 1", () => {
    expect([20, 60, 300, 400].map(seedPostCount)).toEqual([10, 15, 75, 75]);
    const slots = planSeedPosts({ worldSeed: 7, population, communities: spec.communities });
    expect(slots).toHaveLength(15);
    expect(slots.map((s) => s.seq)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    expect(slots.every((s) => s.simMinute >= -1440 && s.simMinute <= -61)).toBe(true);
    expect(slots.some((s) => s.platform === "feed")).toBe(true);
    for (const c of spec.communities)
      expect(slots.some((s) => s.communitySlug === c.slug)).toBe(true);
    expect(
      slots.every(
        (s) => population.find((a) => a.index === s.authorIndex)?.activityTier !== "lurker",
      ),
    ).toBe(true);
    expect(planSeedPosts({ worldSeed: 7, population, communities: spec.communities })).toEqual(
      slots,
    );
  });

  it("keeps normalised texts and writes a deterministic line for every ref the model skipped", () => {
    const slots = planSeedPosts({ worldSeed: 7, population, communities: spec.communities }).slice(
      0,
      2,
    );
    const out = completeSeedPosts(
      { posts: [{ ref: 1, content: "Morning drills done.", topics: ["drills"], sentiment: 0.4 }] },
      slots,
    );
    expect(out[0]).toEqual({ content: "Morning drills done.", topics: ["drills"], sentiment: 0.4 });
    expect(out[1]).toMatchObject({ topics: [slots[1]?.topic], sentiment: 0.1 });
    expect(out[1]?.content.length).toBeGreaterThan(0);
  });

  it("resolves provisional handles in index order with _2, _3 suffixes", () => {
    expect(
      resolveHandles([
        { index: 0, handle: "@maria42~0" },
        { index: 1, handle: "@maria42~1" },
        { index: 2, handle: "@ben7~2" },
        { index: 3, handle: "@maria42~3" },
      ]),
    ).toEqual(
      new Map([
        [0, "@maria42"],
        [1, "@maria42_2"],
        [2, "@ben7"],
        [3, "@maria42_3"],
      ]),
    );
  });

  it("keeps suffixed handles within 20 characters and never reuses a natural _2 handle", () => {
    const long = "@abcdefghijklmnopqrst";
    const resolved = resolveHandles([
      { index: 0, handle: `${long}~0` },
      { index: 1, handle: "@kim_2~1" },
      { index: 2, handle: `${long}~2` },
      { index: 3, handle: "@kim~3" },
      { index: 4, handle: "@kim~4" },
    ]);
    expect([...resolved.values()]).toEqual([
      long,
      "@kim_2",
      "@abcdefghijklmnopqr_2",
      "@kim",
      "@kim_3",
    ]);
    expect([...resolved.values()].every((h) => /^@[a-z0-9_]{3,20}$/.test(h))).toBe(true);
  });
});
