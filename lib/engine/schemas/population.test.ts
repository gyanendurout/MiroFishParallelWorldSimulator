import { describe, expect, it } from "vitest";

import { NormalizationError } from "./normalize";
import {
  normalizePopulationSpec,
  projectShares,
  type Community,
  type FixedSegment,
  type PopulationSpecContext,
  type PopulationSpecLLM,
  type Segment,
} from "./population";

type RawSegment = PopulationSpecLLM["segments"][number];

const rawSegment = (id: string, overrides: Partial<RawSegment> = {}): RawSegment => ({
  id,
  name: `Segment ${id}`,
  share: 0.25,
  description: "Players who share habits and buying patterns.",
  demographics: { ageRange: { min: 25, max: 60 }, regions: ["US-South"], incomeBand: "middle" },
  psychographics: ["values quality", "reads reviews"],
  platforms: { feed: 0.6, forum: 0.4 },
  baseline: { awareness: 0.4, sentiment: 0.1, intent: 0.2 },
  concerns: ["price"],
  persuasionTriggers: ["reviews"],
  influencerShare: 0.1,
  priceSensitivity: 3,
  isSkeptic: false,
  interestTags: ["gear", "reviews"],
  ...overrides,
});

const rawCommunity = (slug: string): PopulationSpecLLM["communities"][number] => ({
  slug,
  name: slug,
  description: "A place to talk.",
  topicTags: [slug],
  segmentAffinity: [],
});

const rawSpec = (overrides: Partial<PopulationSpecLLM> = {}): PopulationSpecLLM => ({
  worldBrief: "Players compare paddles before buying. ".repeat(30),
  subject: { name: "Kestrel Apex", kind: "product", aliases: ["Apex"], isPublic: false },
  competitors: ["a value challenger brand"],
  segments: ["AA", "BB", "CC", "DD"].map((id) => rawSegment(id)),
  namedActors: [
    {
      key: "kestrel",
      name: "Kestrel Paddle Co.",
      role: "brand",
      description: "The maker.",
      stance: 0.6,
      platforms: { feed: 0.9, forum: 0.3 },
      followerShare: 0.35,
    },
  ],
  communities: ["general-chat", "gear-talk", "deals"].map(rawCommunity),
  worldVariables: [{ key: "price", value: "249" }],
  ...overrides,
});

const DEFAULT_COMMUNITIES: Community[] = ["general-chat", "gear-talk", "deals"].map((slug) => ({
  slug,
  name: slug,
  description: "Template community.",
  topicTags: [slug],
  segmentAffinity: {},
}));
const seeds: PopulationSpecContext = { source: "seeds", defaultCommunities: DEFAULT_COMMUNITIES };
const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

describe("projectShares", () => {
  it("normalises to 1 inside [0.02, 0.6] with 3-decimal shares", () => {
    const shares = projectShares([0.9, 0.05, 0.03, 0.02]);

    expect(sum(shares)).toBeCloseTo(1, 9);
    expect(Math.max(...shares)).toBeLessThanOrEqual(0.6);
    expect(Math.min(...shares)).toBeGreaterThanOrEqual(0.02);
    expect(
      shares.every(
        (s) =>
          Number.isInteger(Math.round(s * 1000)) &&
          Math.abs(s * 1000 - Math.round(s * 1000)) < 1e-9,
      ),
    ).toBe(true);
  });

  it("splits equal weights evenly", () => {
    expect(projectShares([0.9, 0.9, 0.9, 0.9])).toEqual([0.25, 0.25, 0.25, 0.25]);
  });
});

describe("normalizePopulationSpec", () => {
  it("renormalises shares that sum to 0.9 so they sum to 1", () => {
    const raw = rawSpec({
      segments: [0.3, 0.3, 0.2, 0.1].map((share, i) =>
        rawSegment(`S${i}X`, {
          share,
          baseline: { awareness: 0.4, sentiment: i === 3 ? -0.3 : 0.1, intent: 0.2 },
        }),
      ),
    });

    const { spec, repairs } = normalizePopulationSpec(raw, seeds);

    expect(Math.abs(sum(spec.segments.map((s) => s.share)) - 1)).toBeLessThanOrEqual(0.001);
    expect(repairs).toContain("segment shares renormalised");
  });

  it("adds a skeptic with at least a 10% share when the seeds describe none", () => {
    const raw = rawSpec({
      segments: [0.4, 0.3, 0.25, 0.05].map((share, i) =>
        rawSegment(`S${i}X`, {
          share,
          baseline: { awareness: 0.4, sentiment: 0.3 - i * 0.1, intent: 0.2 },
        }),
      ),
    });

    const { spec } = normalizePopulationSpec(raw, seeds);
    const skeptic = spec.segments.find((s) => s.isSkeptic);

    expect(skeptic?.id).toBe("S3X");
    expect(skeptic?.share).toBeGreaterThanOrEqual(0.1);
    expect(skeptic?.baseline.sentiment).toBeLessThanOrEqual(-0.25);
    expect(Math.abs(sum(spec.segments.map((s) => s.share)) - 1)).toBeLessThanOrEqual(0.001);
  });

  it("only flags the skeptic for library segments, never moving the user's shares", () => {
    const fixedSegments = [0.4, 0.3, 0.2, 0.1].map((share, i) => ({
      name: `Library ${i}`,
      share,
      description: "Library segment with fixed values.",
      id: `LIB${i}`,
    }));

    const { spec } = normalizePopulationSpec(rawSpec(), {
      ...seeds,
      source: "library",
      fixedSegments,
    });

    expect(spec.segments.map((s) => s.share)).toEqual([0.4, 0.3, 0.2, 0.1]);
    expect(spec.segments.filter((s) => s.isSkeptic)).toHaveLength(1);
    expect(spec.segments.every((s) => s.baseline.sentiment === 0.1)).toBe(true);
  });

  it("caps awareness at 0.6 before an unreleased subject launches and at 0.95 otherwise", () => {
    const segments = ["AA", "BB", "CC", "DD"].map((id) =>
      rawSegment(id, { baseline: { awareness: 0.99, sentiment: -0.3, intent: 0.2 } }),
    );

    const unreleased = normalizePopulationSpec(rawSpec({ segments }), seeds).spec;
    const publicSubject = normalizePopulationSpec(
      rawSpec({
        segments,
        subject: { name: "Kestrel", kind: "brand", aliases: [], isPublic: true },
      }),
      seeds,
    ).spec;

    expect(unreleased.segments.every((s) => s.baseline.awareness === 0.6)).toBe(true);
    expect(publicSubject.segments.every((s) => s.baseline.awareness === 0.95)).toBe(true);
  });

  it("fills communities from the template and gives every segment an affinity of at least 0.3", () => {
    const { spec, repairs } = normalizePopulationSpec(
      rawSpec({ communities: [rawCommunity("only-one")] }),
      seeds,
    );

    expect(spec.communities.map((c) => c.slug)).toEqual(["only-one", "general-chat", "gear-talk"]);
    expect(
      spec.segments.every((s) =>
        spec.communities.some((c) => (c.segmentAffinity[s.id] ?? 0) >= 0.3),
      ),
    ).toBe(true);
    expect(repairs).toContain("communities filled from the template");
  });

  it("adds an official brand actor when the model named none", () => {
    const { spec } = normalizePopulationSpec(rawSpec({ namedActors: [] }), seeds);

    expect(spec.namedActors).toEqual([
      expect.objectContaining({
        key: "subject-official",
        role: "brand",
        name: "Kestrel Apex Official",
      }),
    ]);
  });

  it("keeps the 8 largest of 10 segments", () => {
    const segments = Array.from({ length: 10 }, (_, i) =>
      rawSegment(`S${i}X`, { share: (i + 1) / 55 }),
    );

    const { spec } = normalizePopulationSpec(rawSpec({ segments }), seeds);

    expect(spec.segments.map((s) => s.id)).toEqual([
      "S2X",
      "S3X",
      "S4X",
      "S5X",
      "S6X",
      "S7X",
      "S8X",
      "S9X",
    ]);
  });

  it("asks for a repair when fewer than 4 segments remain", () => {
    const raw = rawSpec({ segments: [rawSegment("AA"), rawSegment("BB")] });

    expect(() => normalizePopulationSpec(raw, seeds)).toThrow(NormalizationError);
  });

  it("de-duplicates segment ids, swaps reversed age ranges and clamps numbers", () => {
    const segments = [
      rawSegment("dup", {
        demographics: { ageRange: { min: 70, max: 20 }, regions: [], incomeBand: "low" },
        priceSensitivity: 9,
        influencerShare: 2,
      }),
      rawSegment("dup"),
      rawSegment("CC", { baseline: { awareness: 0.4, sentiment: -0.5, intent: 0.2 } }),
      rawSegment("DD"),
    ];

    const { spec } = normalizePopulationSpec(rawSpec({ segments }), seeds);

    expect(spec.segments.map((s) => s.id)).toEqual(["DUP", "DUP_2", "CC", "DD"]);
    expect(spec.segments[0]?.demographics.ageRange).toEqual([20, 70]);
    expect(spec.segments[0]?.demographics.regions).toEqual(["US"]);
    expect(spec.segments[0]?.priceSensitivity).toBe(5);
    expect(spec.segments[0]?.influencerShare).toBe(0.4);
  });

  it("cuts a world brief longer than 300 words at a sentence end", () => {
    const { spec } = normalizePopulationSpec(
      rawSpec({ worldBrief: "Short sentence here. ".repeat(120) }),
      seeds,
    );

    expect(spec.worldBrief.split(" ").length).toBeLessThanOrEqual(300);
    expect(spec.worldBrief.endsWith(".")).toBe(true);
  });

  it("parses world variables into typed values", () => {
    expect(normalizePopulationSpec(rawSpec(), seeds).spec.worldVariables).toEqual({ price: 249 });
  });
});

type RawActor = PopulationSpecLLM["namedActors"][number];
const rawActor = (i: number, role: RawActor["role"] = "media"): RawActor => ({
  key: `actor-${i}`,
  name: `Actor ${i}`,
  role,
  description: "An account.",
  stance: 0,
  platforms: { feed: 0.5, forum: 0.5 },
  followerShare: 0.1,
});

const COMPLETE_SEGMENT: Segment = {
  id: "REG",
  name: "Regular recreational",
  share: 0.25,
  description: "Plays a few times a week and buys a paddle every two years.",
  demographics: { ageRange: [30, 64], regions: ["US-South"], incomeBand: "middle" },
  psychographics: ["social", "value-minded"],
  platforms: { feed: 0.7, forum: 0.4 },
  baseline: { awareness: 0.45, sentiment: 0.1, intent: 0.18 },
  concerns: ["value"],
  persuasionTriggers: ["club recommendations"],
  influencerShare: 0.1,
  priceSensitivity: 3,
  isSkeptic: false,
  interestTags: ["rec-play", "gear"],
};

describe("normalizePopulationSpec caps and keys", () => {
  it("keeps the first 6 communities", () => {
    const slugs = Array.from({ length: 8 }, (_, i) => `room-${i}`);

    const { spec } = normalizePopulationSpec(
      rawSpec({ communities: slugs.map(rawCommunity) }),
      seeds,
    );

    expect(spec.communities.map((c) => c.slug)).toEqual(slugs.slice(0, 6));
  });

  it("keeps at most 12 named actors, the last one the brand when the model named none", () => {
    const namedActors = Array.from({ length: 15 }, (_, i) => rawActor(i));

    const { spec } = normalizePopulationSpec(rawSpec({ namedActors }), seeds);

    expect(spec.namedActors).toHaveLength(12);
    expect(spec.namedActors.slice(-2).map((a) => a.key)).toEqual(["actor-10", "subject-official"]);
  });

  it("keeps the first 12 actors when one of them is the brand", () => {
    const namedActors = Array.from({ length: 15 }, (_, i) =>
      rawActor(i, i === 3 ? "brand" : "media"),
    );

    const { spec } = normalizePopulationSpec(rawSpec({ namedActors }), seeds);

    expect(spec.namedActors.map((a) => a.key)).toEqual(namedActors.slice(0, 12).map((a) => a.key));
  });

  it("derives community and actor keys from the name when the key has no usable character", () => {
    const { spec } = normalizePopulationSpec(
      rawSpec({
        communities: [
          { ...rawCommunity("x"), slug: "!!!", name: "Gear Talk" },
          rawCommunity("deals"),
          rawCommunity("news"),
        ],
        namedActors: [{ ...rawActor(1, "brand"), key: "\u200B", name: "Rival Pro" }],
      }),
      seeds,
    );

    expect(spec.communities[0]?.slug).toBe("gear-talk");
    expect(spec.namedActors.map((a) => a.key)).toEqual(["rival-pro"]);
  });

  it("matches community affinity refs the way segment ids are built", () => {
    const deals = {
      ...rawCommunity("deals"),
      segmentAffinity: [{ segmentId: "value seekers", weight: 0.9 }],
    };

    const { spec } = normalizePopulationSpec(
      rawSpec({
        segments: ["AA", "BB", "CC", "value seekers"].map((id) => rawSegment(id)),
        communities: [rawCommunity("general-chat"), rawCommunity("gear-talk"), deals],
      }),
      seeds,
    );

    expect(spec.segments.map((s) => s.id)).toContain("VALUE_SEEKER");
    expect(spec.communities[2]?.segmentAffinity).toEqual({ VALUE_SEEKER: 0.9 });
  });

  it("never fails on one-emoji names, emoji descriptions or names without slug characters", () => {
    const segments = [
      rawSegment("AA", { name: "\u{1F600}", description: "\u{1F600}".repeat(10) }),
      rawSegment("BB", { name: "...", interestTags: [] }),
      rawSegment("CC"),
      rawSegment("DD"),
    ];
    const namedActors = [{ ...rawActor(1, "brand"), name: "\u{1F600}" }];

    const { spec } = normalizePopulationSpec(rawSpec({ segments, namedActors }), seeds);

    expect(spec.segments[0]?.name).toBe("\u{1F600}.");
    expect(spec.segments[0]?.description).toBe(
      `\u{1F600}.: ${"\u{1F600}".repeat(10)} (simulated segment).`,
    );
    expect(spec.segments[1]?.interestTags).toEqual(["general", "general"]);
    expect(spec.namedActors[0]?.name).toBe("\u{1F600}.");
  });
});

describe("normalizePopulationSpec with library and user segments", () => {
  const WEST: RawSegment["demographics"] = {
    ageRange: { min: 30, max: 40 },
    regions: ["US-West"],
    incomeBand: "high",
  };
  const SHARES = [0.3, 0.2, 0.2, 0.15, 0.15];
  const userSegments: FixedSegment[] = ["A", "B", "C", "D", "E"].map((letter, i) => ({
    name: `Seg ${letter}`,
    share: SHARES[i] ?? 0.2,
    description: "A user-defined segment with its own description.",
  }));

  it("fills a user segment the model skipped from the segment's own fields", () => {
    const { spec, repairs } = normalizePopulationSpec(rawSpec(), {
      ...seeds,
      source: "user",
      fixedSegments: userSegments,
    });

    expect(spec.segments.map((s) => [s.id, s.share])).toEqual([
      ["SEG_A", 0.3],
      ["SEG_B", 0.2],
      ["SEG_C", 0.2],
      ["SEG_D", 0.15],
      ["SEG_E", 0.15],
    ]);
    expect(spec.segments[0]?.demographics.regions).toEqual(["US-South"]);
    expect(spec.segments[4]).toMatchObject({
      name: "Seg E",
      description: "A user-defined segment with its own description.",
      demographics: { ageRange: [18, 75], regions: ["US"], incomeBand: "middle" },
      baseline: { sentiment: 0 },
    });
    expect(repairs).toContain("segment_filled_from_source");
  });

  it("completes a user segment from the model segment with the same name", () => {
    const segments = [
      rawSegment("AA", { name: "seg b", demographics: { ...WEST, incomeBand: "low" } }),
      rawSegment("BB", { name: "seg a", demographics: WEST }),
      rawSegment("CC"),
      rawSegment("DD"),
      rawSegment("EE"),
    ];

    const { spec, repairs } = normalizePopulationSpec(rawSpec({ segments }), {
      ...seeds,
      source: "user",
      fixedSegments: userSegments,
    });

    expect(spec.segments[0]).toMatchObject({
      id: "SEG_A",
      name: "Seg A",
      demographics: { ageRange: [30, 40], regions: ["US-West"], incomeBand: "high" },
    });
    expect(spec.segments[1]).toMatchObject({ id: "SEG_B", demographics: { incomeBand: "low" } });
    expect(repairs).not.toContain("segment_filled_from_source");
  });

  it("never hands a model segment matched by name to another segment by position", () => {
    // Arrange: the model segment at position 1 is named like user segment 0.
    const segments = ["AA", "BB", "CC", "DD", "EE"].map((id, i) =>
      rawSegment(id, i === 1 ? { name: "seg a", demographics: WEST } : {}),
    );

    // Act
    const { spec, repairs } = normalizePopulationSpec(rawSpec({ segments }), {
      ...seeds,
      source: "user",
      fixedSegments: userSegments,
    });

    // Assert: segment B finds no free model segment, so it is completed from its own fields.
    expect(spec.segments[0]?.demographics.regions).toEqual(["US-West"]);
    expect(spec.segments[1]).toMatchObject({
      id: "SEG_B",
      demographics: { ageRange: [18, 75], regions: ["US"], incomeBand: "middle" },
    });
    expect(spec.segments[2]?.demographics.regions).toEqual(["US-South"]);
    expect(repairs).toContain("segment_filled_from_source");
  });

  it("completes library segments even when the model wrote none", () => {
    const library: FixedSegment[] = ["NEW", "REG", "IMP", "VALUE"].map((id, i) => ({
      ...COMPLETE_SEGMENT,
      id,
      name: `Library ${id}`,
      share: [0.3, 0.3, 0.2, 0.2][i] ?? 0.25,
    }));

    const { spec, repairs } = normalizePopulationSpec(rawSpec({ segments: [] }), {
      ...seeds,
      source: "library",
      fixedSegments: library,
    });

    expect(spec.segments.map((s) => [s.id, s.share, s.baseline.sentiment])).toEqual([
      ["NEW", 0.3, 0.1],
      ["REG", 0.3, 0.1],
      ["IMP", 0.2, 0.1],
      ["VALUE", 0.2, 0.1],
    ]);
    expect(spec.segments.filter((s) => s.isSkeptic).map((s) => s.id)).toEqual(["NEW"]);
    // Library segments are complete by design: the normal library path logs no fill repair.
    expect(repairs).not.toContain("segment_filled_from_source");
  });
});
