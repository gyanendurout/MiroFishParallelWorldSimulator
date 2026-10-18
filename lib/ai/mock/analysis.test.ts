import { describe, expect, it } from "vitest";

import type { NarrativesMock } from "./contexts";
import {
  HUMAN_VALIDATION_CONDITION,
  mockNarratives,
  mockReportSection,
  mockReportSummary,
  quotable,
} from "./generators/analysis";

type Post = NarrativesMock["posts"][number];
const post = (
  ref: string,
  sentiment: number,
  topic: string | null,
  segmentId: string | null = "REG",
): Post => ({
  ref,
  sentiment,
  topics: topic ? [topic] : [],
  engagement: Number(ref.slice(1)),
  segmentId,
});

describe("mock narratives (ENGINE.md section 19)", () => {
  it("groups posts by tone and topic and derives momentum from the previous window", () => {
    const posts = [
      post("p1", 0.5, "price"),
      post("p2", 0.4, "price"),
      post("p3", -0.5, "durability", "VALUE"),
      post("p4", 0, null, null),
    ];

    const { narratives } = mockNarratives({
      posts,
      previousGroupSizes: { "positive:price": 4, "negative:durability": 1, "neutral:general": 1 },
      negShare: 0.1,
    });

    expect(narratives.map((n) => [n.title, n.momentum])).toEqual([
      ["price - positive", "fading"],
      ["durability - negative", "steady"],
      ["general - neutral", "steady"],
    ]);
    expect(narratives[0]?.representativePostRefs).toEqual(["p2", "p1"]);
    expect(narratives[2]?.segmentsDriving).toEqual([]);
  });

  it("breaks ties in UTF-16 code-unit order, whatever the runtime locale", () => {
    const { narratives } = mockNarratives({
      posts: [post("p1", 0.5, "a"), post("p2", 0.5, "B")],
      previousGroupSizes: {},
      negShare: 0,
    });

    expect(narratives.map((n) => n.title)).toEqual(["B - positive", "a - positive"]);
  });

  it("raises a price-backlash risk above 30% negative posts and a durability risk otherwise", () => {
    const negative = [post("p1", -0.6, "price"), post("p2", -0.4, "price")];

    const backlash = mockNarratives({ posts: negative, previousGroupSizes: {}, negShare: 0.5 });
    const durability = mockNarratives({
      posts: [post("p3", -0.4, "durability"), post("p4", 0.3, "price")],
      previousGroupSizes: {},
      negShare: 0.2,
    });
    const calm = mockNarratives({
      posts: [post("p5", 0.3, "price")],
      previousGroupSizes: {},
      negShare: 0,
    });

    expect(backlash.risks.map((r) => r.title)).toEqual(["Price backlash"]);
    expect(backlash.narratives[0]?.momentum).toBe("rising");
    expect(durability.risks.map((r) => r.title)).toEqual(["Durability doubts"]);
    expect(calm.risks).toEqual([]);
    expect(mockNarratives({ posts: [], previousGroupSizes: {}, negShare: 0.9 })).toEqual({
      narratives: [],
      risks: [],
    });
  });
});

describe("mock report writing", () => {
  it("quotes verbatim prefixes cut at a word boundary", () => {
    expect(quotable("short")).toBe("short");
    expect(quotable(`${"word ".repeat(40)}end`)).toHaveLength(159);
    expect(quotable("x".repeat(200))).toHaveLength(160);
  });

  it("writes a section from paragraphs, two cited quotes and the section's recommendations", () => {
    const draft = mockReportSection({
      sectionId: "recommendations",
      paragraphs: ["Intent is 0.31 at $249."],
      quotes: [
        { ref: "P-1a2b", content: "Worth it." },
        { ref: "P-3c4d", content: "Too pricey." },
        { ref: "P-5e6f", content: "Unused." },
      ],
      charts: [],
      risks: [],
      recommendations: ["Test $229"],
      complianceConditions: [{ text: "Approval pending", open: true }],
    });

    expect(draft.bodyMd).toBe(
      'Intent is 0.31 at $249.\n\n> "Worth it." [[P-1a2b]]\n\n> "Too pricey." [[P-3c4d]]',
    );
    expect(draft.evidence).toHaveLength(2);
    expect(draft.recommendations[0]).toMatchObject({
      text: "Test $229",
      basisSectionId: "recommendations",
    });
  });

  it("titles the summary with the rule verdict, or the bottom line when there is no verdict", () => {
    const base = {
      subjectName: "Kestrel Apex",
      baselineLabel: "$199",
      sectionTitles: ["Verdict"],
      predictions: [],
    };

    const memo = mockReportSummary({ ...base, ruleVerdict: "conditional_go", bottomLine: null });
    const pulse = mockReportSummary({ ...base, ruleVerdict: null, bottomLine: "Mixed reception." });
    const bare = mockReportSummary({ ...base, ruleVerdict: null, bottomLine: null });

    expect(memo.verdict?.conditions[0]?.text).toBe(HUMAN_VALIDATION_CONDITION);
    expect(memo.bottomLine).toBeNull();
    expect(pulse.title).toBe("Kestrel Apex: Mixed reception. ($199)");
    expect(pulse.verdict).toBeNull();
    expect(bare.bottomLine?.text).toBe("Directional result; validate with real buyers.");
  });
});
