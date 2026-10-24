import { describe, expect, it } from "vitest";

import { hasOpenCompliance, renderPredictionsMd, renderVerdictMd, toWriterVerdict } from "./summary";
import { finalizeVerdict } from "./verdict";

const b = { median: 0.2, p10: 0.18, p90: 0.22, n: 3 };
const inputs = { evaluatedLetter: "A" as const, sentiment: b, negShare: { ...b, median: 0.1 }, intentDelta: { ...b, median: 0.06, p10: 0.01 }, redSegments: [], goodSegments: [], risingNegative: false, replicas: 3, openCompliance: false };
const section = (over: object) => ({ id: "risks", title: "Risks", status: "ok" as const, attempts: 1, bodyMd: "", charts: [], evidence: [], ...over });

describe("summary-and-predictions (ENGINE §17.2, §17.4, §17.5)", () => {
  it("turns the writer's verdict draft into the override request finalizeVerdict expects", () => {
    expect(toWriterVerdict({ value: "limited_release", overrideReason: " Value seekers turn [[P3]] ", conditions: [], whatWouldChangeOurMind: ["a"] })).toEqual({ to: "limited_release", reason: "Value seekers turn [[P3]]", conditions: [], whatWouldChangeOurMind: ["a"] });
    expect(toWriterVerdict({ value: "no_go", overrideReason: null, conditions: [], whatWouldChangeOurMind: [] }).reason).toBe("");
    expect(toWriterVerdict(null)).toEqual({ to: null, reason: "", conditions: [], whatWouldChangeOurMind: [] });
  });

  it("renders the verdict with its evidence table, conditions and what would change our mind", () => {
    const { verdict } = finalizeVerdict({ inputs, humanEvidenceAttached: false, writer: toWriterVerdict(null) });
    const md = renderVerdictMd(verdict);
    expect(md).toContain("**Verdict: Conditional go** · evidence grade E4 (synthetic)");
    expect(md).toContain("| sentimentMean | A | 0.20 | 0.18–0.22 | 0.15 | yes |");
    expect(md).toContain("### What would change our mind");
    expect(md).toContain("(human_validation)");
  });

  it("shows a cited writer move and never lifts the verdict above the E4 ceiling", () => {
    const moved = finalizeVerdict({ inputs: { ...inputs, sentiment: { ...b, median: 0.05 } }, humanEvidenceAttached: false, writer: { to: "go", reason: "Strong intent [[P1]]", conditions: [], whatWouldChangeOurMind: [] } });
    expect([moved.verdict.value, moved.clamped]).toEqual(["conditional_go", true]);
    const down = finalizeVerdict({ inputs: { ...inputs, sentiment: { ...b, median: 0.05 } }, humanEvidenceAttached: false, writer: { to: "limited_release", reason: "Value seekers turn [[P3]]", conditions: [], whatWouldChangeOurMind: [] } });
    expect(renderVerdictMd(down.verdict)).toContain("The writer moved it from conditional_go to limited_release: Value seekers turn [[P3]]");
  });

  it("renders predictions with escaped basis cells, or a placeholder when there are none", () => {
    const md = renderPredictionsMd([{ metric: "intentMean", label: "Purchase intent", letter: "A", median: 0.31, p10: 0.29, p90: 0.33, n: 3, unit: "score", confidence: 0.85, confidenceWord: "High", basis: "12 | agents\nx", evidenceGrade: "E4" }]);
    expect(md).toContain("| Purchase intent | A | 0.31 | 0.29–0.33 | High | 12 \\| agents x |");
    expect(renderPredictionsMd([])).toBe("No headline predictions.");
  });

  it("reads open compliance conditions only from finished sections", () => {
    expect(hasOpenCompliance([section({ complianceConditions: [{ text: "Certification pending", open: true }] })])).toBe(true);
    expect(hasOpenCompliance([section({ complianceConditions: [{ text: "None", open: false }] }), section({ id: "timeline" })])).toBe(false);
    expect(hasOpenCompliance([section({ id: "timeline", status: "failed", complianceConditions: [{ text: "x", open: true }] })])).toBe(false);
    expect(hasOpenCompliance([section({ status: "failed" })])).toBe(true);
    expect(hasOpenCompliance([])).toBe(false);
  });
});
