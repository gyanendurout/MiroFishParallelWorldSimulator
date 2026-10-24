import { describe, expect, it } from "vitest";

import type { ReportDto } from "./contract-stub";
import { liftsTable, MANDATORY_LABEL, predictionsTable, reportToMarkdown, tableToCsv } from "./export-model";

const POST = "0192f1c4-aaaa-7bbb-8ccc-00000000ab12";
const report = {
  id: "r1",
  title: "Kestrel: Conditional go",
  verdict: { label: "Conditional go", ceilingApplied: true },
  predictions: [{ letter: "A", label: "=SUM(1+1)", metric: "intentMean", median: 0.27, p10: 0.23, p90: 0.31, n: 3, confidence: 0.62, confidenceWord: "Moderate", basis: "§4", evidenceGrade: "E4" }],
  sections: [
    { id: "a", title: "Executive summary", status: "ok", bodyMd: "Club players balk [[P12]] and [[P99]] [[N2]].", evidence: [{ ref: "P12", postId: POST, quote: null }] },
    { id: "b", title: "Risks", status: "failed", bodyMd: "secret", evidence: [] },
  ],
} as unknown as ReportDto;

describe("report export (FR-EXP-01..03)", () => {
  it("writes Markdown with the label first and citations as [post xxxx]", () => {
    const md = reportToMarkdown(report);

    expect(md.startsWith("# Kestrel: Conditional go\n")).toBe(true);
    expect(md).toContain(MANDATORY_LABEL);
    expect(md).toContain("Club players balk [post ab12] and  .");
    expect(md).not.toContain("secret");
    expect(md).toContain("This section is missing: it could not be written");
    expect(md).toContain("## Predictions");
  });

  it("exports raw numbers, not display text", () => {
    const csv = tableToCsv(predictionsTable(report));

    expect(csv).toContain(",0.27,0.23,0.31,3,");
  });

  it("neutralises formula-looking text cells", () => {
    expect(tableToCsv(predictionsTable(report))).toContain("'=SUM(1+1)");
  });

  it("exports lifts with raw numbers and an empty band cell when absent", () => {
    const csv = tableToCsv(liftsTable([{ metric: "intentMean", variant: "B", kind: "ratio", median: -0.13, p10: null, p90: null, n: 1, classification: "no_clear_difference", paired: false }]));

    expect(csv).toContain("intentMean,B,ratio,-0.13,,,1,no_clear_difference,no");
  });
});
