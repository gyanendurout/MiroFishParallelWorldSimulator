import { describe, expect, it } from "vitest";

import { createRng } from "@/lib/utils/rng";

import type { PersonaBatchMock, PopulationSpecMock } from "./contexts";
import { mockPersonaBatch, mockPopulationSpec, mockSeedPosts } from "./generators/world";

const SPEC_CONTEXT: PopulationSpecMock = {
  subjectHint: null,
  isPublic: false,
  entities: [],
  facts: [],
  fixedSegments: null,
  communities: [],
  actors: [{ key: "subject-official", name: "Brand official", role: "brand" }],
  worldVariables: { price: 249 },
};

describe("mock population spec (ENGINE.md section 19)", () => {
  it("falls back to a generic brief, subject and competitors without seeds", () => {
    const spec = mockPopulationSpec(SPEC_CONTEXT);

    expect(spec.subject.name).toBe("the subject");
    expect(spec.worldBrief).toBe(
      "A community of buyers discusses the subject and its alternatives.",
    );
    expect(spec.competitors).toEqual(["Competitor A", "Competitor B"]);
    expect(spec.segments).toHaveLength(5);
    expect(spec.worldVariables).toEqual([{ key: "price", value: "249" }]);
  });

  it("uses the most salient brand, other brands as competitors and fixed library segments", () => {
    const spec = mockPopulationSpec({
      ...SPEC_CONTEXT,
      entities: [
        { name: "Rival Pro", type: "brand", salience: 0.5 },
        { name: "Kestrel Apex", type: "product", salience: 0.9 },
        { name: "Austin", type: "place", salience: 0.8 },
      ],
      facts: ["The Apex costs $249."],
      fixedSegments: [
        {
          id: "REG",
          name: "Regular recreational",
          share: 0.6,
          description: "Weekly club players.",
        },
        { name: "Unnamed", share: 0.4, description: "A segment without an id." },
      ],
    });

    expect(spec.subject.name).toBe("Kestrel Apex");
    expect(spec.competitors).toEqual(["Rival Pro"]);
    expect(spec.worldBrief).toBe("The Apex costs $249.");
    expect(spec.segments.map((s) => s.id)).toEqual(["REG", "SEG_2"]);
  });
});

describe("mock personas and seed posts", () => {
  const agent = (overrides: Partial<PersonaBatchMock["agents"][number]>) => ({
    index: 0,
    age: 40,
    segmentId: "REG",
    segmentName: "Regular recreational",
    segmentDescription: "Weekly club players.",
    region: "US-South",
    interests: [],
    extraversion: 0.5,
    agreeableness: 0.5,
    aware: true,
    baselineSentiment: 0,
    ...overrides,
  });

  it("derives voice and stance from OCEAN traits, awareness and baseline sentiment", () => {
    const { personas } = mockPersonaBatch(
      {
        subjectName: "Kestrel Apex",
        agents: [
          agent({ index: 0, extraversion: 0.9, agreeableness: 0.2, baselineSentiment: 0.4 }),
          agent({ index: 1, extraversion: 0.2, baselineSentiment: -0.4 }),
          agent({ index: 2, aware: false }),
          agent({ index: 3 }),
        ],
      },
      createRng("pws:7:mock:persona_batch:0:0"),
    );

    expect(personas.map((p) => [p.voice.tone, p.voice.verbosity, p.voice.emoji])).toEqual([
      ["blunt", "chatty", "frequent"],
      ["friendly", "terse", "rare"],
      ["friendly", "medium", "rare"],
      ["friendly", "medium", "rare"],
    ]);
    expect(personas.map((p) => p.stanceText)).toEqual([
      "Currently interested in Kestrel Apex.",
      "Currently skeptical about Kestrel Apex.",
      "Has not heard about Kestrel Apex yet.",
      "Currently undecided about Kestrel Apex.",
    ]);
    expect(personas[0]?.bio).toContain("the game");
  });

  it("mentions the subject in seed posts only when it is public", () => {
    const posts = Array.from({ length: 30 }, (_, ref) => ({
      ref,
      platform: "feed" as const,
      topics: [],
    }));
    const secret = mockSeedPosts(
      { subjectName: "Kestrel Apex", subjectIsPublic: false, posts },
      createRng("pws:7:seed"),
    );
    const known = mockSeedPosts(
      { subjectName: "Kestrel Apex", subjectIsPublic: true, posts },
      createRng("pws:7:seed"),
    );

    expect(secret.posts.some((p) => p.content.includes("Kestrel Apex"))).toBe(false);
    expect(known.posts.some((p) => p.content.includes("Kestrel Apex"))).toBe(true);
  });
});
