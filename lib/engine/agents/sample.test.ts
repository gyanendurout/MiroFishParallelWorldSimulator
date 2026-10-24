// lib/engine/agents/sample.test.ts
import { describe, expect, it } from "vitest";

import { AgentAttributesSchema } from "@/lib/engine/schemas";
import { testCommunities, testSegments, testSpec } from "@/tests/helpers/spec-fixture";

import { assignSegments, meanDegree, sampleWorldAgents, segmentQuotas } from "./sample";

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

describe("segment quotas (ENGINE §4.1)", () => {
  it("floors quotas and gives the remainder to the largest fractional parts", () => {
    expect([...segmentQuotas(testSegments(), 80).values()]).toEqual([8, 16, 20, 14, 8, 6, 6, 2]);
    expect([...segmentQuotas(testSegments(), 12).values()]).toEqual([1, 3, 3, 2, 1, 1, 1, 0]);
  });

  it("assigns exactly the quotas after the seeded shuffle", () => {
    const ids = assignSegments(testSegments(), 80, 42);
    expect(ids).toHaveLength(80);
    expect(ids.filter((id) => id === "IMP")).toHaveLength(20);
  });
});

describe("attribute sampling (ENGINE §4.2)", () => {
  it("gives identical attributes for the same spec and seed, different ones for another seed", () => {
    const a = sampleWorldAgents({ spec: testSpec(), n: 80, worldSeed: 42, indices: range(84) });
    expect(
      sampleWorldAgents({ spec: testSpec(), n: 80, worldSeed: 42, indices: range(84) }),
    ).toEqual(a);
    expect(
      sampleWorldAgents({ spec: testSpec(), n: 80, worldSeed: 43, indices: range(84) }),
    ).not.toEqual(a);
  });

  it("draws attributes in the documented order (regression vector)", () => {
    const [agent] = sampleWorldAgents({ spec: testSpec(), n: 80, worldSeed: 42, indices: [0] });
    expect(agent).toMatchObject(AGENT0_VECTOR);
  });

  it("keeps tier shares within ±5 points of target at N = 300", () => {
    const spec = testSpec({
      segments: testSegments().map((s) => ({ ...s, influencerShare: 0.15 })),
    });
    const agents = sampleWorldAgents({ spec, n: 300, worldSeed: 11, indices: range(300) });
    const share = (pred: (a: (typeof agents)[number]) => boolean): number =>
      agents.filter(pred).length / 300;
    expect(Math.abs(share((a) => a.activityTier === "lurker") - 0.5)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(share((a) => a.activityTier === "occasional") - 0.3)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(share((a) => a.activityTier === "regular") - 0.15)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(share((a) => a.activityTier === "heavy") - 0.05)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(share((a) => a.influenceTier === "nano") - 0.85)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(share((a) => a.influenceTier === "macro") - 0.03)).toBeLessThanOrEqual(0.05);
  });

  it("keeps every attribute in range and promotes macro agents to at least regular", () => {
    const agents = sampleWorldAgents({
      spec: testSpec(),
      n: 300,
      worldSeed: 5,
      indices: range(300),
    });
    for (const a of agents) {
      expect(a.attributes.stubbornness).toBeGreaterThanOrEqual(0.1);
      expect(a.attributes.stubbornness).toBeLessThanOrEqual(0.9);
      expect(a.attributes.communities.length).toBeGreaterThanOrEqual(1);
      expect(a.attributes.communities.length).toBeLessThanOrEqual(3);
      expect(a.attributes.platforms.feed >= 0.15 || a.attributes.platforms.forum >= 0.15).toBe(
        true,
      );
      if (a.influenceTier === "macro") expect(["regular", "heavy"]).toContain(a.activityTier);
    }
  });

  it("gives named actors their fixed attributes", () => {
    const [brand] = sampleWorldAgents({ spec: testSpec(), n: 80, worldSeed: 42, indices: [80] });
    expect(brand).toMatchObject({
      index: 80,
      segmentId: null,
      actorRole: "brand",
      activityTier: "heavy",
      influenceTier: "macro",
      aware: true,
      baseline: { awareness: 1, sentiment: 0.6, intent: 0 },
    });
    expect(brand?.attributes.stubbornness).toBe(0.8);
    expect(brand?.attributes.communities).toEqual(["general-chat", "gear-talk", "deals"]);
    expect(brand?.attributes.interestTags.length).toBeGreaterThanOrEqual(3);
  });

  it("caps an actor at three communities (the first in spec order) when the spec has six", () => {
    const extra = ["drills", "tournaments", "coaching"].map((slug) => ({
      ...testCommunities()[0],
      slug,
      name: slug,
      topicTags: [slug],
    }));
    const spec = testSpec({ communities: [...testCommunities(), ...extra] });
    const [brand] = sampleWorldAgents({ spec, n: 80, worldSeed: 42, indices: [80] });
    expect(brand?.attributes.communities).toEqual(["general-chat", "gear-talk", "deals"]);
    expect(AgentAttributesSchema.safeParse(brand?.attributes).success).toBe(true);
  });

  it("targets dBar(N) = clamp(round(10·(N/60)^0.5), 6, 25)", () => {
    expect([20, 60, 80, 150, 300].map(meanDegree)).toEqual([6, 10, 12, 16, 22]);
  });
});

// Pins the §4.2 draw order: any reordering of draws in sampleAgent changes these values.
const AGENT0_VECTOR = {
  segmentId: "ENTH",
  activityTier: "lurker",
  influenceTier: "nano",
  aware: true,
  attributes: {
    age: 26,
    region: "US-South",
    experience: "experienced",
    priceSensitivity: 1,
    outDegreeTarget: 5,
    communities: ["gear-talk"],
  },
};
