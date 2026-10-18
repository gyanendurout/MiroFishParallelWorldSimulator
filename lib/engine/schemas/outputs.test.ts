import { describe, expect, it } from "vitest";

import { normalizeCharts, type ChartSpecLLM } from "./chart-spec";
import { normalizePanelMapping } from "./interview";
import { normalizeKgExtraction, normalizeMergeDecisions } from "./knowledge";
import { normalizeNarrativeSet, type NarrativeSetLLM } from "./narrative";
import {
  normalizeReportSection,
  normalizeReportSummary,
  type ReportSectionDraftLLM,
} from "./report";

const ID1 = "0192f1b4-0000-7000-8000-0000000000b1";
const ID2 = "0192f1b4-0000-7000-8000-0000000000b2";

describe("normalizeKgExtraction", () => {
  const chunk =
    "Kestrel Paddle Co. launched the Kestrel Apex at $249. It competes with a value challenger brand.";

  it("drops items whose quote is not in the chunk and links only known entities", () => {
    const result = normalizeKgExtraction(
      {
        entities: [
          {
            name: "Kestrel Apex",
            type: "product",
            aliases: ["Apex", "kestrel apex"],
            description: "Flagship.",
            quote: "launched the Kestrel Apex at $249",
          },
          {
            name: "Moon Paddle",
            type: "product",
            aliases: [],
            description: "Invented.",
            quote: "not in the text",
          },
        ],
        relations: [
          {
            source: "Kestrel Apex",
            target: "Moon Paddle",
            type: "Competes With",
            description: "",
            quote: "It competes with",
          },
          {
            source: "Apex",
            target: "Kestrel Apex",
            type: "same",
            description: "",
            quote: "It competes with",
          },
        ],
        facts: [
          {
            statement: "Apex costs $249.",
            entities: ["Kestrel Apex", "Moon Paddle"],
            quote: "at $249",
            confidence: 1.4,
          },
        ],
      },
      { chunkText: chunk },
    );

    expect(result.entities.map((e) => e.name)).toEqual(["Kestrel Apex"]);
    expect(result.entities[0]?.aliases).toEqual(["Apex"]);
    expect(result.relations).toEqual([]);
    expect(result.facts).toEqual([
      {
        statement: "Apex costs $249.",
        entities: ["Kestrel Apex"],
        quote: "at $249",
        confidence: 1,
      },
    ]);
  });

  it("matches quotes and relation endpoints across zero-width characters", () => {
    const zw = "\u200B";

    const result = normalizeKgExtraction(
      {
        entities: [
          {
            name: `Kestrel${zw}Apex`,
            type: "product",
            aliases: [],
            description: "",
            quote: `Kestrel${zw}Apex costs`,
          },
          { name: "Rival", type: "brand", aliases: [], description: "", quote: "Rival" },
        ],
        relations: [
          {
            source: `Kestrel${zw}Apex`,
            target: "Rival",
            type: "competes_with",
            description: "",
            quote: "competes with Rival",
          },
        ],
        facts: [],
      },
      { chunkText: `The Kestrel${zw}Apex costs $249 and competes with Rival.` },
    );

    expect(result.entities.map((e) => e.name)).toEqual(["KestrelApex", "Rival"]);
    expect(result.relations.map((r) => [r.source, r.target])).toEqual([["KestrelApex", "Rival"]]);
  });

  it("keeps the first decision per pair and drops pairs out of range", () => {
    const result = normalizeMergeDecisions(
      {
        decisions: [
          { pair: 1, same: true },
          { pair: 1, same: false },
          { pair: 7, same: true },
          { pair: 0.5, same: true },
          { pair: 0, same: false },
        ],
      },
      { pairCount: 3 },
    );

    expect(result.decisions).toEqual([
      { pair: 0, same: false },
      { pair: 1, same: true },
    ]);
  });
});

describe("normalizeNarrativeSet", () => {
  const base = {
    title: "Price backlash",
    summary: "Too expensive.",
    stance: "negative" as const,
    segmentsDriving: ["value", "NOPE"],
    momentum: "rising" as const,
    shareOfPosts: 0.7,
  };

  it("maps post refs to ids, removes unknown refs and drops narratives with no valid post", () => {
    const raw: NarrativeSetLLM = {
      narratives: [
        { ...base, representativePostRefs: ["P1", "P9"] },
        { ...base, title: "Ghost", representativePostRefs: ["P8"] },
        { ...base, title: "Second", representativePostRefs: ["p2"], shareOfPosts: 0.7 },
      ],
      risks: [
        {
          ...base,
          representativePostRefs: ["P1"],
          probability: "high",
          impact: "severe",
          proximity: "near",
          recoverability: "hard",
          leadingIndicator: "Refund requests",
          mitigation: "Clarify warranty",
        },
      ],
    };

    const result = normalizeNarrativeSet(raw, {
      postRefs: new Map([
        ["P1", ID1],
        ["P2", ID2],
      ]),
      segmentIds: ["VALUE"],
    });

    expect(result.narratives.map((n) => n.title)).toEqual(["Price backlash", "Second"]);
    expect(result.narratives[0]?.segmentsDriving).toEqual(["VALUE"]);
    expect(result.narratives.reduce((sum, n) => sum + n.shareOfPosts, 0)).toBeLessThanOrEqual(1);
    expect(result.removedRefs).toEqual(["P9", "P8"]);
    expect(result.risks[0]?.risk).toMatchObject({ probabilityValue: 0.7, proximityDays: 3 });
  });

  it("ignores zero-width characters in post refs and segment ids", () => {
    const result = normalizeNarrativeSet(
      {
        narratives: [
          {
            ...base,
            representativePostRefs: ["P1\u200B", "\u200B"],
            segmentsDriving: ["\u200Bvalue"],
          },
        ],
        risks: [],
      },
      { postRefs: new Map([["P1", ID1]]), segmentIds: ["VALUE"] },
    );

    expect(result.narratives[0]?.representativePostIds).toEqual([ID1]);
    expect(result.narratives[0]?.segmentsDriving).toEqual(["VALUE"]);
    expect(result.removedRefs).toEqual([]);
  });
});

const chart = (overrides: Partial<ChartSpecLLM> = {}): ChartSpecLLM => ({
  id: "Intent Trend",
  type: "trajectory",
  title: "Intent rises fastest at $249",
  caption: "Median with 10-90% band.",
  series: [{ key: "A:intentMean", label: "Baseline", band: true }],
  x: { kind: "round", label: "Round" },
  y: { label: "Intent", unit: "share", min: 0, max: null },
  ...overrides,
});
const chartCtx = {
  knownSeriesKeys: new Set(["A:intentMean"]),
  base: "n = 80 agents x 3 replicas, Day 8",
};

describe("normalizeCharts", () => {
  it("keeps valid charts and drops unknown series and incompatible axes", () => {
    const result = normalizeCharts(
      [
        chart(),
        chart({ id: "bad-key", series: [{ key: "Z:nope", label: "?", band: false }] }),
        chart({ id: "bad-axis", x: { kind: "price", label: "Price" } }),
      ],
      chartCtx,
    );

    expect(result.charts).toEqual([
      expect.objectContaining({
        id: "intent-trend",
        base: chartCtx.base,
        y: { label: "Intent", unit: "share", min: 0 },
      }),
    ]);
    expect(result.dropped).toEqual([
      { chartId: "bad-key", reason: "unknown_series" },
      { chartId: "bad-axis", reason: "incompatible_axis" },
    ]);
  });
});

describe("normalizeReportSection", () => {
  it("re-derives risk labels, renumbers recommendations, strips HTML and keeps known evidence", () => {
    const { section } = normalizeReportSection(
      {
        bodyMd: "Intro <script>x</script>[[P1]]\n\n\n\nMore.",
        charts: [chart()],
        evidence: [
          { ref: "p1", quote: "great paddle" },
          { ref: "P7", quote: null },
        ],
        risks: [
          {
            title: "Backlash",
            description: "",
            letter: "A",
            probability: "low",
            probabilityValue: 0.9,
            impact: "high",
            proximity: "immediate",
            recoverability: "moderate",
            leadingIndicator: "",
            mitigation: "",
          },
        ],
        recommendations: [
          { text: "", expectedEffect: "", confidence: 0.5, basisSectionId: "" },
          {
            text: "Test $229",
            expectedEffect: "More intent",
            confidence: 0.6,
            basisSectionId: "price-value",
          },
        ],
        complianceConditions: [],
      },
      {
        id: "risks",
        title: "Risks",
        attempts: 1,
        postRefs: new Map([["P1", ID1]]),
        charts: chartCtx,
      },
    );

    expect(section.bodyMd).toBe("Intro x[[P1]]\n\nMore.");
    expect(section.evidence).toEqual([{ ref: "P1", postId: ID1, quote: "great paddle" }]);
    expect(section.risks?.[0]).toMatchObject({ probability: "high", proximityDays: 1 });
    expect(section.recommendations).toEqual([
      expect.objectContaining({ rank: 1, text: "Test $229" }),
    ]);
    expect(section).not.toHaveProperty("complianceConditions");
  });

  it("validates summary predictions against known metrics and letters and fills a bottom line", () => {
    const summary = normalizeReportSummary(
      {
        title: "",
        executiveSummaryMd: "Sentiment improves. Details follow.",
        bottomLine: null,
        predictions: [
          { metric: "intentMean", letter: "a", label: "Intent", basis: "80 agents" },
          { metric: "madeUp", letter: "A", label: "?", basis: "" },
          { metric: "intentMean", letter: "C", label: "?", basis: "" },
        ],
        verdict: null,
      },
      { letters: ["A", "B"], hasVerdict: false, fallbackTitle: "Is $249 right?" },
    );

    expect(summary.title).toBe("Is $249 right?");
    expect(summary.predictions).toEqual([
      { metric: "intentMean", letter: "A", label: "Intent", basis: "80 agents" },
    ]);
    expect(summary.bottomLine).toEqual({ text: "Sentiment improves.", confidence: 0.5 });
  });
});

describe("normalizePanelMapping", () => {
  it("nulls out-of-range values with the unmapped flag and drops unknown agents", () => {
    const result = normalizePanelMapping(
      {
        mappings: [
          {
            agentRef: "A1",
            questionId: "likely",
            value: 4,
            values: null,
            label: "Probably",
            confidence: 0.9,
          },
          { agentRef: "A1", questionId: "nps", value: 11, values: null, label: "?", confidence: 2 },
          {
            agentRef: "A1",
            questionId: "gg@249",
            value: 3,
            values: null,
            label: "Maybe",
            confidence: 0.8,
          },
          {
            agentRef: "ZZ",
            questionId: "likely",
            value: 1,
            values: null,
            label: "",
            confidence: 1,
          },
        ],
      },
      {
        agentRefs: ["A1"],
        questions: [
          { id: "likely", type: "scale", scale: { min: 1, max: 5 } },
          { id: "nps", type: "scale", scale: { min: 0, max: 10 } },
          { id: "gg", type: "price_gg" },
        ],
      },
    );

    expect(result.mappings.map((m) => [m.questionId, m.value, m.flags])).toEqual([
      ["likely", 4, []],
      ["nps", null, ["unmapped"]],
      ["gg@249", 3, []],
    ]);
  });
});

const EMPTY_DRAFT: ReportSectionDraftLLM = {
  bodyMd: "",
  charts: [],
  evidence: [],
  risks: [],
  recommendations: [],
  complianceConditions: [],
};
const SECTION_CTX = {
  id: "compliance",
  title: "Compliance",
  attempts: 1,
  postRefs: new Map<string, string>(),
  charts: chartCtx,
};

describe("report verdict, compliance and HTML", () => {
  it("normalises the verdict draft: trimmed text, blank items dropped, lists de-duplicated", () => {
    const summary = normalizeReportSummary(
      {
        title: "Go at $249",
        executiveSummaryMd: "Summary. More.",
        bottomLine: { text: "Not used with a verdict", confidence: 0.9 },
        predictions: [],
        verdict: {
          value: "conditional_go",
          overrideReason: "  because  ",
          conditions: [
            {
              text: "  Validate with humans  ",
              kind: "human_validation",
              owner: " ",
              evidenceRefs: ["P1", "P1", " P2 "],
            },
            { text: "   ", kind: "product", owner: null, evidenceRefs: [] },
          ],
          whatWouldChangeOurMind: ["a", "a", "b", "c", "d", "e"],
        },
      },
      { letters: ["A"], hasVerdict: true, fallbackTitle: "Fallback" },
    );

    expect(summary.bottomLine).toBeNull();
    expect(summary.verdict).toEqual({
      value: "conditional_go",
      overrideReason: "because",
      conditions: [
        {
          text: "Validate with humans",
          kind: "human_validation",
          owner: null,
          evidenceRefs: ["P1", "P2"],
        },
      ],
      whatWouldChangeOurMind: ["a", "b", "c", "d"],
    });
  });

  it("ignores a verdict draft for templates without a verdict", () => {
    const summary = normalizeReportSummary(
      {
        title: "",
        executiveSummaryMd: "One sentence.",
        bottomLine: null,
        predictions: [],
        verdict: {
          value: "go",
          overrideReason: null,
          conditions: [],
          whatWouldChangeOurMind: [],
        },
      },
      { letters: ["A"], hasVerdict: false, fallbackTitle: "Fallback" },
    );

    expect(summary.verdict).toBeNull();
    expect(summary.title).toBe("Fallback");
  });

  it("keeps non-blank compliance conditions, trimmed, with their open flag", () => {
    const { section } = normalizeReportSection(
      {
        ...EMPTY_DRAFT,
        complianceConditions: [
          { text: "  Disclose lab testing  ", open: true },
          { text: "  ", open: false },
          { text: "Approval pending", open: false },
        ],
      },
      SECTION_CTX,
    );

    expect(section.complianceConditions).toEqual([
      { text: "Disclose lab testing", open: true },
      { text: "Approval pending", open: false },
    ]);
  });

  it("strips HTML until no tag can re-form", () => {
    const { section } = normalizeReportSection(
      { ...EMPTY_DRAFT, bodyMd: "<<b>script>alert(1)<</b>/script> ok" },
      SECTION_CTX,
    );

    expect(section.bodyMd).toBe("alert(1) ok");
  });
});
