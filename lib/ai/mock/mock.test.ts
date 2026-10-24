import { describe, expect, it } from "vitest";

import {
  LLM_SCHEMAS,
  normalizeAgentTurn,
  normalizeKgExtraction,
  normalizeMemorySummary,
  normalizeMergeDecisions,
  normalizeNarrativeSet,
  normalizePanelAnswers,
  normalizePanelMapping,
  normalizePersonaBatch,
  normalizePopulationSpec,
  normalizeReportSection,
  normalizeReportSummary,
  normalizeSeedPostBatch,
  type StructuredPurpose,
} from "@/lib/engine/schemas";
import { createRng } from "@/lib/utils/rng";

import type * as C from "./contexts";
import { mockAgentTurn, mockTurnState } from "./generators/turn";
import { mockGenerate, mockSeedKey, panelValues } from "./index";

const P1 = "0192f1b4-0000-7000-8000-0000000000c1";
const SELF = "0192f1b4-0000-7000-8000-0000000000d1";
const OTHER = "0192f1b4-0000-7000-8000-0000000000d2";
const CHUNK =
  "Kestrel Paddle Co. launched the Kestrel Apex at $249. The Kestrel Apex competes with Rival Pro. Rival Pro costs $199 and Kestrel Paddle Co. offers a warranty.";
const COMMUNITY = {
  slug: "gear-talk",
  name: "Gear Talk",
  description: "Gear.",
  topicTags: ["gear"],
  segmentAffinity: {},
};
const QUESTIONS: C.PanelMockQuestion[] = [
  { id: "likely", type: "scale", text: "How likely?", scale: { min: 1, max: 5 } },
  { id: "psm", type: "price_psm", text: "Four prices" },
  { id: "gg", type: "price_gg", text: "At $X?", prices: [199, 249, 299, 333] },
];
const AGENT = { ref: "A1", priceSensitivity: 3, intent: 0.3, sentiment: 0.2, affinities: {} };
const turnCtx: C.AgentTurnMock = {
  activityTier: "heavy",
  priceSensitivity: 4,
  hasPriceVariable: true,
  previous: { awareness: 0.3, sentiment: 0, intent: 0.2, confidence: 0.5 },
  baseline: { sentiment: 0.2, intent: 0.3 },
  shown: [{ ref: "P1", sentiment: 0.6, authorHandle: "@lee_12" }],
  exposedToSubject: true,
  subjectName: "Kestrel Apex",
  segmentConcerns: ["durability"],
  interestTags: ["gear", "reviews"],
  platformsUsed: ["feed"],
  community: null,
};

/** Mock context and normaliser per purpose: the property test runs every generator through both. */
const CASES: Record<StructuredPurpose, { context: unknown; normalize: (raw: never) => unknown }> = {
  kg_extract: {
    context: { chunkText: CHUNK },
    normalize: (raw) => normalizeKgExtraction(raw, { chunkText: CHUNK }),
  },
  kg_merge: {
    context: {
      pairs: [
        { a: "Kestrel Apex", b: "Kestrel Apex Pro" },
        { a: "Rival", b: "Other" },
      ],
    },
    normalize: (raw) => normalizeMergeDecisions(raw, { pairCount: 2 }),
  },
  population_spec: {
    context: {
      subjectHint: null,
      isPublic: false,
      entities: [{ name: "Kestrel Apex", type: "product", salience: 3 }],
      facts: ["As of 2026-10-18: flagships cost $250-333."],
      fixedSegments: null,
      communities: [COMMUNITY],
      actors: [{ key: "kestrel", name: "Kestrel", role: "brand" }],
      worldVariables: { price: 249 },
    } satisfies C.PopulationSpecMock,
    normalize: (raw) =>
      normalizePopulationSpec(raw, {
        source: "seeds",
        defaultCommunities: [
          COMMUNITY,
          { ...COMMUNITY, slug: "deals" },
          { ...COMMUNITY, slug: "general-chat" },
        ],
      }),
  },
  persona_batch: {
    context: {
      subjectName: "Kestrel Apex",
      agents: [0, 1].map((index) => ({
        index,
        age: 40,
        segmentId: "REG",
        segmentName: "Regular",
        segmentDescription: "Plays weekly.",
        region: "US-South",
        interests: ["drills"],
        extraversion: 0.7,
        agreeableness: 0.3,
        aware: index === 0,
        baselineSentiment: 0.2,
      })),
    } satisfies C.PersonaBatchMock,
    normalize: (raw) =>
      normalizePersonaBatch(raw, {
        agents: [0, 1].map((index) => ({ index, fallbackInterests: ["rec-play", "value"] })),
      }),
  },
  seed_posts: {
    context: {
      subjectName: "Kestrel",
      subjectIsPublic: true,
      posts: [
        { ref: 1, platform: "feed", topics: ["gear"] },
        { ref: 2, platform: "forum", topics: ["drills"] },
      ],
    } satisfies C.SeedPostsMock,
    normalize: (raw) =>
      normalizeSeedPostBatch(raw, {
        posts: [
          { ref: 1, platform: "feed" },
          { ref: 2, platform: "forum" },
        ],
      }),
  },
  agent_turn: {
    context: turnCtx,
    normalize: (raw) =>
      normalizeAgentTurn(raw, {
        selfAgentId: SELF,
        ownHandle: "@kim_44",
        shown: [
          {
            ref: "P1",
            postId: P1,
            authorAgentId: OTHER,
            authorHandle: "@lee_12",
            platform: "feed",
            community: null,
          },
        ],
        likedPostIds: new Set(),
        followedAgentIds: new Set(),
        platformsUsed: ["feed"],
        communities: [],
        subjectTerms: ["Kestrel Apex"],
        previous: { awareness: 0.3 },
        exposedToSubject: true,
      }),
  },
  memory_summary: {
    context: { notes: ["a", "b"] },
    normalize: (raw) => normalizeMemorySummary(raw),
  },
  narratives: {
    context: {
      posts: [
        { ref: "P1", sentiment: -0.5, topics: ["price"], engagement: 3, segmentId: "VALUE" },
        { ref: "P2", sentiment: 0.4, topics: ["gear"], engagement: 1, segmentId: "REG" },
      ],
      previousGroupSizes: {},
      negShare: 0.5,
    } satisfies C.NarrativesMock,
    normalize: (raw) =>
      normalizeNarrativeSet(raw, {
        postRefs: new Map([
          ["P1", P1],
          ["P2", OTHER],
        ]),
        segmentIds: ["VALUE", "REG"],
      }),
  },
  report_section: {
    context: {
      sectionId: "timeline",
      paragraphs: ["Intent rose to 0.31 (p10 0.28, p90 0.34)."],
      quotes: [{ ref: "P1", content: "word ".repeat(60) }],
      charts: [],
      risks: [],
      recommendations: ["Test $229"],
      complianceConditions: [],
    } satisfies C.ReportSectionMock,
    normalize: (raw) =>
      normalizeReportSection(raw, {
        id: "timeline",
        title: "Timeline",
        attempts: 1,
        postRefs: new Map([["P1", P1]]),
        charts: { knownSeriesKeys: new Set(), base: "n = 12" },
      }),
  },
  report_summary: {
    context: {
      subjectName: "Kestrel Apex",
      baselineLabel: "$249",
      ruleVerdict: "conditional_go",
      bottomLine: null,
      sectionTitles: ["Timeline"],
      predictions: [{ metric: "intentMean", letter: "A", label: "Intent" }],
    } satisfies C.ReportSummaryMock,
    normalize: (raw) =>
      normalizeReportSummary(raw, { letters: ["A"], hasVerdict: true, fallbackTitle: "Question" }),
  },
  panel_answer: {
    context: {
      agent: AGENT,
      questions: QUESTIONS,
      basePrice: 249,
      valueSeedKey: "pws:7:panel:0",
    } satisfies C.PanelAnswerMock,
    normalize: (raw) =>
      normalizePanelAnswers(raw, {
        questionIds: ["likely", "psm", "gg@199", "gg@249", "gg@299", "gg@333"],
      }),
  },
  panel_map: {
    context: {
      agents: [AGENT],
      questions: QUESTIONS,
      basePrice: 249,
      valueSeedKey: "pws:7:panel:0",
    } satisfies C.PanelMapMock,
    normalize: (raw) =>
      normalizePanelMapping(raw, {
        agentRefs: ["A1"],
        questions: [
          { id: "likely", type: "scale", scale: { min: 1, max: 5 } },
          { id: "psm", type: "price_psm" },
          { id: "gg", type: "price_gg" },
        ],
      }),
  },
};

describe.each(Object.keys(CASES) as StructuredPurpose[])("mock %s", (purpose) => {
  const { context, normalize } = CASES[purpose];
  const generate = (seed: number) =>
    mockGenerate(purpose, context, createRng(mockSeedKey(seed, purpose, 1, 0)));

  it("passes the wire schema, normalisation and strict validation for 50 seeds", () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const raw = LLM_SCHEMAS[purpose].parse(generate(seed));
      expect(() => normalize(raw as never)).not.toThrow();
    }
  });

  it("is a pure function of (context, stream key)", () => {
    expect(generate(42)).toEqual(generate(42));
  });
});

describe("mock behaviour (ENGINE.md section 19)", () => {
  it("extracts entities that occur at least twice and facts with numbers", () => {
    const raw = mockGenerate("kg_extract", { chunkText: CHUNK }, createRng("k")) as {
      entities: { name: string }[];
      facts: unknown[];
    };

    expect(raw.entities.map((e) => e.name)).toEqual([
      "Kestrel Apex",
      "Kestrel Paddle Co",
      "Rival Pro",
    ]);
    expect(raw.facts).toHaveLength(2);
  });

  it("drifts sentiment toward baseline and feed and maps the move to evidence", () => {
    const state = mockTurnState({ ...turnCtx }, { ...createRng("x"), normal: () => 0 });

    expect(state.sentiment).toBeCloseTo(0.35 * 0.2 + 0.25 * 0.6, 12);
    expect(state.evidence).toBe(1);
    expect(state.awareness).toBe(0.6);
    expect(state.intent).toBeCloseTo(0.2 + 0.3 * 0.1 + 0.05 - 0.02, 12);
  });

  it("acts according to the activity tier", () => {
    const turn = mockAgentTurn(turnCtx, createRng("pws:1:mock:agent_turn:1:0"));

    expect(turn.actions.length).toBeGreaterThan(0);
    expect(turn.actions.length).toBeLessThanOrEqual(3);
  });

  it("orders PSM answers and keeps Gabor-Granger likelihood non-increasing in price", () => {
    const values = panelValues(AGENT, QUESTIONS, 249, "pws:7:panel:0");
    const psm = values.find((v) => v.questionId === "psm")?.values ?? [];
    const gg = values.filter((v) => v.questionId.startsWith("gg@")).map((v) => v.value ?? 0);

    expect(psm).toEqual([...psm].toSorted((a, b) => a - b));
    expect(gg).toEqual([...gg].toSorted((a, b) => b - a));
  });
});

describe("mock Forum titles (addendum G12)", () => {
  it("titles every Forum thread post it writes and nothing else", () => {
    const forum: C.AgentTurnMock = { ...turnCtx, platformsUsed: ["forum"], community: "gear-talk" };
    const actions = Array.from(
      { length: 40 },
      (_, i) => mockAgentTurn(forum, createRng(`pws:1:mock:agent_turn:1:${i}`)).actions,
    ).flat();
    const posts = actions.filter((a) => a.type === "post");

    expect(posts.length).toBeGreaterThan(0);
    expect(
      posts.every(
        (a) =>
          a.platform === "forum" && (a.title ?? "").length > 0 && (a.title ?? "").length <= 120,
      ),
    ).toBe(true);
    expect(actions.filter((a) => a.type !== "post").every((a) => a.title === null)).toBe(true);
  });

  it("gives Feed posts no title", () => {
    const actions = Array.from(
      { length: 20 },
      (_, i) => mockAgentTurn(turnCtx, createRng(`pws:1:mock:agent_turn:1:${i}`)).actions,
    ).flat();
    expect(actions.every((a) => a.title === null)).toBe(true);
  });
});
