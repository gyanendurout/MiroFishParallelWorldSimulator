import { describe, expect, it } from "vitest";

import { toCsv } from "@/components/shared/table-format";

import {
  acceptableRange,
  choiceBars,
  npsScore,
  psmPointRows,
  psmSubtitle,
  RESPONSE_COLUMNS,
  responseRows,
  scaleRows,
  summaryLine,
  summaryRows,
  yesNoRows,
} from "./results-model";

const stats = (n: number, distribution: Record<string, number>, mean: number | null = null, top2Box: number | null = null) => ({ n, mean, top2Box, distribution });
const RESULT = { overall: stats(40, { "1": 0.1, "2": 0.1, "3": 0.2, "4": 0.3, "5": 0.3 }, 3.6, 0.6), bySegment: { COMP: stats(16, { "4": 0.5, "5": 0.5 }, 4.5, 1) } };
const SEGMENTS = [{ id: "COMP", name: "Competitive players" }, { id: "VALUE", name: "Value seekers" }];

describe("panel results (FR-INT-06, UI §5.7)", () => {
  it("reads scale shares in value order, overall or by segment", () => {
    expect(scaleRows(RESULT, { min: 1, max: 5 }, SEGMENTS, "all")).toEqual([{ id: "all", label: "All agents", n: 40, hist: [0.1, 0.1, 0.2, 0.3, 0.3] }]);
    expect(scaleRows(RESULT, { min: 1, max: 5 }, SEGMENTS, "segment")).toEqual([{ id: "COMP", label: "Competitive players", n: 16, hist: [0, 0, 0, 0.5, 0.5] }]);
  });

  it("sorts choice bars by share", () => {
    expect(choiceBars(stats(40, { Kestrel: 0.2, "Keep mine": 0.5, Rival: 0.3 }), ["Kestrel", "Rival", "Keep mine"]).map((bar) => bar.id)).toEqual(["Keep mine", "Rival", "Kestrel"]);
  });

  it("splits yes and no per segment", () => {
    expect(yesNoRows({ overall: stats(40, { yes: 0.35, no: 0.65 }), bySegment: {} }, SEGMENTS, "all")).toEqual([{ id: "all", label: "All agents", n: 40, yes: 0.35, no: 0.65 }]);
    expect(yesNoRows({ overall: stats(10, { "1": 0.2, "0": 0.8 }), bySegment: {} }, SEGMENTS, "all")[0]).toMatchObject({ yes: 0.2, no: 0.8 });
  });

  it("computes NPS for 0–10 scales and writes base lines", () => {
    expect(npsScore({ "10": 0.2, "9": 0.1, "8": 0.3, "5": 0.4 })).toBe(-10);
    expect(summaryLine(RESULT.overall)).toBe("n = 40 · mean 3.6 · top-2 box 60%");
    expect(summaryLine(stats(8, {}))).toBe("n = 8");
  });

  it("states PSM exclusions and the small-sample warning (EN §18.4)", () => {
    expect(psmSubtitle({ n: 74, excluded: 6 })).toBe("n = 74 · 6 excluded (out of order)");
    expect(psmSubtitle({ n: 24, excluded: 0 })).toBe("n = 24 · too few answers for stable price points");
    expect(psmSubtitle({ n: 60, excluded: 0 })).toBe("n = 60");
  });

  it("writes the acceptable range only when both ends exist", () => {
    const format = (price: number) => `$${price}`;

    expect(acceptableRange({ pmc: 179, pme: 239 }, format)).toBe("Acceptable range $179–$239");
    expect(acceptableRange({ pmc: null, pme: 239 }, format)).toBeNull();
  });

  it("builds response and summary rows for export", () => {
    const answers = [
      { agentIndex: 0, segmentId: "COMP", questionId: "q1", text: "Probably.", value: 4, values: null, label: "Likely" },
      { agentIndex: 1, segmentId: null, questionId: "psm", text: "About 150.", value: null, values: [120, 150, 220, 300], label: "" },
    ];
    const questions = [{ id: "q1", text: "How likely?" }, { id: "psm", text: "Prices?" }];
    const rows = responseRows(answers, questions, SEGMENTS, (index) => `Agent ${index}`);

    expect(rows[0]).toMatchObject({ agent: "Agent 0", segment: "Competitive players", question: "How likely?", value: 4 });
    expect(rows[1]).toMatchObject({ segment: "", value: "120 / 150 / 220 / 300" });
    expect(summaryRows({ q1: RESULT }, questions, SEGMENTS)).toEqual([
      { question: "How likely?", group: "All agents", n: 40, mean: 3.6, top2: 0.6 },
      { question: "How likely?", group: "Competitive players", n: 16, mean: 4.5, top2: 1 },
    ]);
  });

  it("lists the four PSM points with raw prices for export", () => {
    const rows = psmPointRows({ pmc: 179, opp: 199, ipp: 214, pme: null }, (price) => `$${price}`);

    expect(rows.map((row) => row.point)).toEqual(["PMC", "OPP", "IPP", "PME"]);
    expect(rows[0]).toMatchObject({ price: "$179", price__sort: 179 });
    expect(rows[3]).toMatchObject({ price: "—", price__sort: "" });
  });

  it("neutralises formulas in agent text when the responses are exported", () => {
    const rows = responseRows(
      [{ agentIndex: 0, segmentId: null, questionId: "q1", text: "=HYPERLINK(\"http://evil\")", value: 3, values: null, label: "" }],
      [{ id: "q1", text: "How likely?" }],
      [],
      () => "Agent 0",
    );

    expect(toCsv(RESPONSE_COLUMNS, rows)).toContain("'=HYPERLINK");
  });
});
