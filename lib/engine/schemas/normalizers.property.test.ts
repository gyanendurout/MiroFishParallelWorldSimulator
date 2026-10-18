import { describe, expect, it } from "vitest";
import { z } from "zod";

import { createRng, type Rng } from "@/lib/utils/rng";

import {
  AgentTurnLLMSchema,
  ChartSpecLLMSchema,
  KgExtractionLLMSchema,
  MemorySummaryLLMSchema,
  MergeDecisionsLLMSchema,
  NarrativeSetLLMSchema,
  NormalizationError,
  PanelAnswersLLMSchema,
  PanelMappingLLMSchema,
  PersonaBatchLLMSchema,
  PopulationSpecLLMSchema,
  ReportSectionDraftLLMSchema,
  ReportSummaryLLMSchema,
  SCALAR_METRIC_KEYS,
  SeedPostBatchLLMSchema,
  countWords,
  normalizeAgentTurn,
  normalizeCharts,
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
  projectShares,
  type AgentTurnContext,
  type ChartContext,
  type Community,
  type FixedSegment,
  type KgExtractionLLM,
  type MappedQuestion,
  type Platform,
  type PopulationSpec,
  type PopulationSpecContext,
  type Segment,
  type SegmentSource,
} from "./index";

/**
 * Seeded property tests (ENGINE.md section 0.3): on any wire-valid input every normaliser returns
 * a value its strict schema accepts (each one parses its own output) or, for a seeds-sourced
 * population spec only, asks for a repair with NormalizationError. Inputs are generated from each
 * wire schema's JSON Schema, with ordinary text and the hostile cases normalisation must survive:
 * control characters, lone surrogates, zero-width, combining and right-to-left characters.
 */
const ITERATIONS = 300;

type JsonNode = Readonly<Record<string, unknown>>;
const isNode = (value: unknown): value is JsonNode =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asNode = (value: unknown): JsonNode => (isNode(value) ? value : {});
const asList = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

const PIECES = [
  "a",
  "Z",
  "m",
  "e",
  "t",
  " ",
  " ",
  " ",
  "\u00e9",
  "\u201c",
  "\u2019",
  "\u2014",
  "\n",
  "\t",
  ".",
  ",",
  "!",
  "?",
  "-",
  "_",
  "@",
  "#",
  "$",
  "%",
  "(",
  ")",
  "\u{1F600}",
  "0",
  "7",
  "42",
  "\u00df",
  "\u0130",
  "\u0141",
  "\u65e5\u672c",
  "\u0645\u0631",
  "\u200b",
  "\u0301",
  "\u00a0",
  "\r\n",
  "\ufeff",
  "\u202e",
  "\u0000",
  "\u0085",
  "\ud800",
  "<",
  ">",
  "[",
  "]",
  "*",
  "\\",
];
/** Values the contexts below know, so normalisers take their main paths as well as their drops. */
const TOKENS = [
  "P1",
  "P2",
  "p1",
  "T1",
  "R1",
  "P9",
  "@lee_12",
  "@kim_44",
  "lee_12",
  "AA",
  "BB",
  "VALUE",
  "value",
  "price",
  "A:intentMean",
  "Z:nope",
  "intentMean",
  "A",
  "b",
  "q1",
  "q1@249",
  "A1",
  "gg",
  "general-chat",
  "gear-talk",
  "",
];
const NUMBERS = [0, -0, 1, -1, 0.5, 0.25, -0.25, 0.02, 0.6, 0.999, 2, -2, 3.7, -9, 5, 7, 100, 1e9];

function text(rng: Rng): string {
  const roll = rng.next();
  if (roll < 0.05) return "";
  if (roll < 0.35) return rng.pick(TOKENS);
  const length = rng.bernoulli(0.05) ? rng.int(0, 3000) : rng.int(0, 40);
  return Array.from({ length }, () => rng.pick(PIECES)).join("");
}

const number = (rng: Rng): number =>
  rng.bernoulli(0.7) ? rng.pick(NUMBERS) : (rng.next() - 0.5) * 20;

function generate(node: JsonNode, rng: Rng): unknown {
  const anyOf = asList(node.anyOf);
  if (anyOf.length > 0) return generate(asNode(rng.pick(anyOf)), rng);
  const options = asList(node.enum);
  if (options.length > 0) return rng.pick(options);
  const type: unknown = Array.isArray(node.type) ? rng.pick(asList(node.type)) : node.type;
  switch (type) {
    case "object":
      return Object.fromEntries(
        Object.entries(asNode(node.properties)).map(([key, child]) => [
          key,
          generate(asNode(child), rng),
        ]),
      );
    case "array":
      return Array.from({ length: rng.bernoulli(0.1) ? rng.int(0, 40) : rng.int(0, 6) }, () =>
        generate(asNode(node.items), rng),
      );
    case "string":
      return text(rng);
    case "number":
    case "integer":
      return number(rng);
    case "boolean":
      return rng.bernoulli(0.5);
    default:
      return null;
  }
}

/** Draws wire-valid values: generated from the schema's JSON Schema, then parsed by the schema. */
function sampler<T>(schema: z.ZodType<T>): (rng: Rng) => T {
  const json = asNode(z.toJSONSchema(schema));
  return (rng) => schema.parse(generate(json, rng));
}

/** Runs `check` on ITERATIONS seeded cases and returns the first three failures. */
function failuresOf(label: string, check: (rng: Rng) => void): string[] {
  const failures: string[] = [];
  for (let i = 0; i < ITERATIONS && failures.length < 3; i += 1) {
    try {
      check(createRng(`schemas-property:${label}:${i}`));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${label} case ${i}: ${message.slice(0, 400)}`);
    }
  }
  return failures;
}

const isForbidden = (code: number): boolean =>
  (code < 0x20 && code !== 0x09 && code !== 0x0a) ||
  (code >= 0x7f && code <= 0x9f) ||
  (code >= 0x200b && code <= 0x200d) ||
  code === 0x2060 ||
  code === 0xfeff;

/** Well-formed, with no control character but tab and newline and no zero-width character. */
const isScrubbed = (value: string): boolean =>
  value.isWellFormed() && !Array.from(value).some((ch) => isForbidden(ch.codePointAt(0) ?? 0));

const id = (n: number): string => `0192f1b4-0000-7000-8000-${n.toString(16).padStart(12, "0")}`;
const POST_REFS = new Map(["P1", "P2", "P3", "P4", "P5", "P9"].map((ref, i) => [ref, id(16 + i)]));
const DEFAULT_COMMUNITIES: Community[] = ["general-chat", "gear-talk", "deals"].map((slug) => ({
  slug,
  name: slug,
  description: "Template community.",
  topicTags: [slug],
  segmentAffinity: {},
}));
const LIBRARY_SEGMENT: Segment = {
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
const CHART_CONTEXT: ChartContext = {
  knownSeriesKeys: new Set(["A:intentMean", "A:sentimentMean", "B:intentMean", "hist:A:sentiment"]),
  base: "n = 80 agents x 3 replicas, Day 8",
};
const QUESTIONS: readonly MappedQuestion[] = [
  { id: "sc", type: "scale" },
  { id: "nps", type: "scale", scale: { min: 0, max: 10 } },
  { id: "yn", type: "yesno" },
  { id: "pick", type: "choice", optionCount: 3 },
  { id: "md", type: "choice", choiceMode: "best_worst", optionCount: 4 },
  { id: "psm", type: "price_psm" },
  { id: "gg", type: "price_gg" },
  { id: "open", type: "open" },
];

function fixedSegmentsFor(source: "library" | "user", rng: Rng): FixedSegment[] {
  const shares = projectShares(Array.from({ length: rng.int(4, 8) }, () => 1 + rng.next() * 5));
  return shares.map((share, k) => ({
    ...(source === "library" ? { ...LIBRARY_SEGMENT, id: `LIB${k}` } : {}),
    name: `Fixed ${k}`,
    share,
    description: "A fixed segment with a description of sufficient length.",
  }));
}

function populationContext(rng: Rng): PopulationSpecContext {
  const source = rng.pick(["seeds", "seeds", "seeds", "library", "user"] as const);
  return source === "seeds"
    ? { source, defaultCommunities: DEFAULT_COMMUNITIES }
    : {
        source,
        defaultCommunities: DEFAULT_COMMUNITIES,
        fixedSegments: fixedSegmentsFor(source, rng),
      };
}

/** ENGINE.md section 3.2 rules 5-10, checked on the repaired spec. */
function checkPopulation(spec: PopulationSpec, source: SegmentSource): void {
  const cap = spec.subject.isPublic ? 0.95 : 0.6;
  const affinity = (s: Segment): boolean =>
    spec.communities.some((c) => (c.segmentAffinity[s.id] ?? 0) >= 0.3);
  const texts = [spec.worldBrief, spec.subject.name, ...spec.segments.map((s) => s.name)];
  const broken = [
    !spec.segments.some((s) => s.isSkeptic || s.baseline.sentiment <= -0.15) && "no skeptic",
    spec.segments.some((s) => s.baseline.awareness > cap) && "awareness above its cap",
    !spec.segments.every(affinity) && "a segment without a community",
    !spec.namedActors.some((a) => a.role === "brand") && "no brand actor",
    spec.segments.some((s) => s.platforms.feed + s.platforms.forum < 0.2) && "platforms below 0.2",
    countWords(spec.worldBrief) > 300 && "world brief over 300 words",
    !texts.every(isScrubbed) && "unscrubbed text",
  ].filter((problem): problem is string => typeof problem === "string");
  if (broken.length > 0) throw new Error(`${source}: ${broken.join(", ")}`);
}

function turnContext(rng: Rng): AgentTurnContext {
  const shown = (ref: string, post: number, author: number, platform: Platform) => ({
    ref,
    postId: id(post),
    authorAgentId: id(author),
    authorHandle: author === 26 ? "@kim_44" : author === 27 ? "@lee_12" : null,
    platform,
    community: platform === "forum" ? "gear-talk" : null,
  });
  return {
    selfAgentId: id(26),
    ownHandle: "@kim_44",
    shown: [
      shown("P1", 16, 27, "feed"),
      shown("P2", 17, 26, "feed"),
      shown("T1", 18, 27, "forum"),
      shown("R1", 19, 25, "forum"),
    ],
    likedPostIds: new Set(rng.bernoulli(0.3) ? [id(16)] : []),
    followedAgentIds: new Set(rng.bernoulli(0.3) ? [id(27)] : []),
    platformsUsed: rng.pick<readonly Platform[]>([["feed", "forum"], ["feed"], ["forum"], []]),
    communities: rng.pick<readonly string[]>([["gear-talk"], [], ["gear-talk", "deals"]]),
    subjectTerms: rng.pick<readonly string[]>([["Kestrel Apex", "Apex"], [], ["C++", "a.b"], [""]]),
    previous: { awareness: rng.pick([0, 0.1, 0.5, 0.9]) },
    exposedToSubject: rng.bernoulli(0.5),
  };
}

const ZERO_WIDTH_SPACE = String.fromCharCode(0x200b);

describe("normalisers are total on wire-valid input (seeded, 300 cases each)", () => {
  it("normalizePopulationSpec repairs every spec; only seeds may ask for a repair call", () => {
    const draw = sampler(PopulationSpecLLMSchema);
    const failures = failuresOf("population", (rng) => {
      const first = draw(rng);
      const raw =
        first.segments.length < 4 && rng.bernoulli(0.9)
          ? {
              ...first,
              segments: [...first.segments, ...draw(rng).segments, ...draw(rng).segments],
            }
          : first;
      const ctx = populationContext(rng);
      try {
        checkPopulation(normalizePopulationSpec(raw, ctx).spec, ctx.source);
      } catch (error) {
        if (!(error instanceof NormalizationError && ctx.source === "seeds")) throw error;
      }
    });

    expect(failures).toEqual([]);
  });

  it("normalizeAgentTurn", () => {
    const draw = sampler(AgentTurnLLMSchema);
    const failures = failuresOf("agent-turn", (rng) => {
      const { turn } = normalizeAgentTurn(draw(rng), turnContext(rng));
      const contents = turn.actions.flatMap((a) => ("content" in a ? [a.content] : []));
      if (![turn.innerThought, turn.memoryNote, ...contents].every(isScrubbed)) {
        throw new Error("unscrubbed text");
      }
    });

    expect(failures).toEqual([]);
  });

  it("normalizeKgExtraction and normalizeMergeDecisions", () => {
    const drawExtraction = sampler(KgExtractionLLMSchema);
    const drawMerge = sampler(MergeDecisionsLLMSchema);
    const names = ["Kestrel", "Apex", "kestrel apex"];
    const failures = failuresOf("knowledge", (rng) => {
      const chunkText = `${text(rng)} The Kestrel Apex costs $249. ${text(rng)}`;
      const quote = (fallback: string): string =>
        rng.bernoulli(0.6) ? chunkText.slice(rng.int(0, 20), rng.int(20, 400)) : fallback;
      const raw = drawExtraction(rng);
      const anchored: KgExtractionLLM = {
        entities: raw.entities.map((e) => ({
          ...e,
          quote: quote(e.quote),
          name: rng.bernoulli(0.5) ? rng.pick(names) : e.name,
        })),
        relations: raw.relations.map((r) => ({
          ...r,
          quote: quote(r.quote),
          source: rng.pick([...names, r.source]),
          target: rng.pick([...names, r.target]),
        })),
        facts: raw.facts.map((f) => ({ ...f, quote: quote(f.quote) })),
      };
      normalizeKgExtraction(anchored, { chunkText });
      normalizeMergeDecisions(drawMerge(rng), { pairCount: rng.int(0, 50) });
    });

    expect(failures).toEqual([]);
  });

  it("normalizeNarrativeSet", () => {
    const draw = sampler(NarrativeSetLLMSchema);
    const refs = ["P1", "p2", "P3", "P4", "P5", "P9", "P77", " P1 ", `P1${ZERO_WIDTH_SPACE}`];
    const failures = failuresOf("narratives", (rng) => {
      const withRefs = <T extends { representativePostRefs: string[] }>(item: T): T =>
        rng.bernoulli(0.7)
          ? {
              ...item,
              representativePostRefs: Array.from({ length: rng.int(0, 7) }, () => rng.pick(refs)),
            }
          : item;
      const raw = draw(rng);
      normalizeNarrativeSet(
        { narratives: raw.narratives.map(withRefs), risks: raw.risks.map(withRefs) },
        { postRefs: POST_REFS, segmentIds: ["AA", "BB", "VALUE"] },
      );
    });

    expect(failures).toEqual([]);
  });

  it("normalizeCharts, normalizeReportSection and normalizeReportSummary", () => {
    const drawChart = sampler(ChartSpecLLMSchema);
    const drawSection = sampler(ReportSectionDraftLLMSchema);
    const drawSummary = sampler(ReportSummaryLLMSchema);
    const keys = ["A:intentMean", "A:sentimentMean", "B:intentMean"];
    const failures = failuresOf("report", (rng) => {
      const charts = Array.from({ length: rng.int(0, 5) }, () => {
        const chart = drawChart(rng);
        const series = Array.from({ length: rng.int(1, 9) }, () => ({
          key: rng.pick(keys),
          label: text(rng),
          band: rng.bernoulli(0.5),
        }));
        const x = { ...chart.x, kind: "round" as const };
        return rng.bernoulli(0.6) ? { ...chart, type: "trajectory" as const, x, series } : chart;
      });
      normalizeCharts(charts, CHART_CONTEXT);
      const draft = drawSection(rng);
      const evidence = draft.evidence.map((e) => ({
        ...e,
        ref: rng.pick(["P1", "p2", "P40", e.ref]),
      }));
      const { section } = normalizeReportSection(
        { ...draft, charts, evidence },
        {
          id: rng.pick(["risks", "verdict", "price-value"]),
          title: "Risks",
          attempts: rng.int(0, 2),
          postRefs: POST_REFS,
          charts: CHART_CONTEXT,
        },
      );
      const rawSummary = drawSummary(rng);
      const predictions = rawSummary.predictions.map((p) =>
        rng.bernoulli(0.7)
          ? {
              ...p,
              metric: rng.pick([...SCALAR_METRIC_KEYS, "bogus"]),
              letter: rng.pick(["A", "b", "Z"]),
            }
          : p,
      );
      const summary = normalizeReportSummary(
        { ...rawSummary, predictions },
        { letters: ["A", "B"], hasVerdict: rng.bernoulli(0.5), fallbackTitle: "Is $249 right?" },
      );
      if (![section.bodyMd, summary.executiveSummaryMd, summary.title].every(isScrubbed)) {
        throw new Error("unscrubbed text");
      }
    });

    expect(failures).toEqual([]);
  });

  it("normalizePersonaBatch, normalizeSeedPostBatch and normalizeMemorySummary", () => {
    const drawPersonas = sampler(PersonaBatchLLMSchema);
    const drawPosts = sampler(SeedPostBatchLLMSchema);
    const drawMemory = sampler(MemorySummaryLLMSchema);
    const fallbacks: readonly (readonly string[])[] = [
      [],
      ["rec-play"],
      ["a", "b", "c", "d", "e", "f", "g"],
    ];
    const failures = failuresOf("world", (rng) => {
      const personas = drawPersonas(rng).personas.map((p) =>
        rng.bernoulli(0.8) ? { ...p, index: rng.int(0, 5) } : p,
      );
      const agents = Array.from({ length: 6 }, (_, index) => ({
        index,
        fallbackInterests: rng.pick(fallbacks),
      }));
      const normalized = normalizePersonaBatch({ personas }, { agents }).personas;
      const posts = drawPosts(rng).posts.map((p) =>
        rng.bernoulli(0.8) ? { ...p, ref: rng.int(0, 5) } : p,
      );
      const platforms = Array.from({ length: 6 }, (_, ref) => ({
        ref,
        platform: rng.pick<Platform>(["feed", "forum"]),
      }));
      normalizeSeedPostBatch({ posts }, { posts: platforms });
      normalizeMemorySummary(drawMemory(rng));
      if (!normalized.every((p) => [p.name, p.bio, ...p.interests].every(isScrubbed))) {
        throw new Error("unscrubbed text");
      }
    });

    expect(failures).toEqual([]);
  });

  it("normalizePanelMapping and normalizePanelAnswers", () => {
    const drawMapping = sampler(PanelMappingLLMSchema);
    const drawAnswers = sampler(PanelAnswersLLMSchema);
    const valueLists: readonly (number[] | null)[] = [
      null,
      [1, 3],
      [50, 99, 199, 299],
      [1],
      [0, 0],
    ];
    const questionIds = ["sc", "nps", "yn", "pick", "md", "psm", "gg@249", "open", "nope", "@249"];
    const failures = failuresOf("panel", (rng) => {
      const mappings = drawMapping(rng).mappings.map((m) => ({
        ...m,
        agentRef: rng.pick(["A1", "A2", "ZZ"]),
        questionId: rng.pick(questionIds),
        values: rng.bernoulli(0.5) ? rng.pick(valueLists) : m.values,
      }));
      normalizePanelMapping({ mappings }, { agentRefs: ["A1", "A2"], questions: QUESTIONS });
      const answers = drawAnswers(rng).answers.map((a) => ({
        ...a,
        questionId: rng.pick([" q1 ", "q1", "q1@249", "nope"]),
      }));
      normalizePanelAnswers({ answers }, { questionIds: ["q1", "q1@249"] });
    });

    expect(failures).toEqual([]);
  });
});
