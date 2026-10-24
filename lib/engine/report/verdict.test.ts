// lib/engine/report/verdict.test.ts
import { describe, expect, it } from "vitest";

import { VerdictSchema, type Band, type VerdictInputs } from "@/lib/engine/schemas";

import { applyOverride, ensureConditions, finalizeVerdict, HUMAN_VALIDATION_CONDITION, INSUFFICIENT_EVIDENCE_CONDITION, ruleVerdict } from "./verdict";

const b = (median: number, p10 = median - 0.02, p90 = median + 0.02): Band => ({ median, p10, p90, n: 3 });
const go: VerdictInputs = { evaluatedLetter: "A", sentiment: b(0.2), negShare: b(0.1), intentDelta: b(0.08, 0.02, 0.1), redSegments: [], goodSegments: [], risingNegative: false, replicas: 3, openCompliance: false };
const writer = { to: null, reason: "", conditions: [], whatWouldChangeOurMind: [] };

describe("verdict (ENGINE §17.5)", () => {
  const cases: [VerdictInputs, string][] = [
    [{ ...go, sentiment: b(-0.2) }, "no_go"], [{ ...go, negShare: b(0.4) }, "no_go"], [{ ...go, intentDelta: b(-0.05) }, "no_go"],
    [go, "go"], [{ ...go, replicas: 2 }, "conditional_go"], [{ ...go, intentDelta: b(0.08, -0.01, 0.1) }, "conditional_go"], [{ ...go, risingNegative: true }, "conditional_go"],
    [{ ...go, sentiment: b(0.05), redSegments: ["VALUE"], goodSegments: ["ENTH"] }, "limited_release"], [{ ...go, sentiment: b(0.05) }, "conditional_go"],
  ];
  it.each(cases)("rule branch %# → %s", (inputs, expected) => {
    expect(ruleVerdict(inputs)).toBe(expected);
  });

  it("gives conditional_go with the insufficient-evidence condition when every median is null (addendum T2.9a-b)", () => {
    const empty: Band = { median: null, p10: null, p90: null, n: 0 };
    const inputs = { ...go, sentiment: empty, negShare: empty, intentDelta: empty, redSegments: ["VALUE"], goodSegments: ["ENTH"], replicas: 0 };
    expect(ruleVerdict(inputs)).toBe("conditional_go");
    const { verdict } = finalizeVerdict({ inputs, humanEvidenceAttached: false, writer });
    expect(verdict.conditions.map((c) => [c.kind, c.text])).toEqual([["product", INSUFFICIENT_EVIDENCE_CONDITION], ["human_validation", HUMAN_VALIDATION_CONDITION]]);
    expect(VerdictSchema.safeParse(verdict).success).toBe(true);
  });

  it("caps go at conditional_go under the E4 ceiling and appends the human-validation condition", () => {
    const { verdict } = finalizeVerdict({ inputs: go, humanEvidenceAttached: false, writer });
    expect([verdict.ruleValue, verdict.value, verdict.label, verdict.ceilingApplied, verdict.override]).toEqual(["go", "conditional_go", "Conditional go", true, null]);
    expect(verdict.conditions).toEqual([{ text: HUMAN_VALIDATION_CONDITION, kind: "human_validation", owner: null, evidenceRefs: [] }]);
    expect(verdict.evidenceTable.map((r) => [r.metric, r.threshold, r.passes])).toEqual([["sentimentMean", 0.15, true], ["negShare", 0.2, true], ["intentMean − baseline", 0.05, true]]);
    expect(verdict.whatWouldChangeOurMind).toHaveLength(2);
    expect(VerdictSchema.safeParse(verdict).success).toBe(true);
    expect(finalizeVerdict({ inputs: { ...go, openCompliance: true }, humanEvidenceAttached: true, writer }).verdict.value).toBe("conditional_go");
    expect(finalizeVerdict({ inputs: go, humanEvidenceAttached: true, writer }).verdict.value).toBe("go");
  });

  it("lets the writer move one step, never above the ceiling, and ignores moves without a reason", () => {
    expect(applyOverride("conditional_go", "conditional_go", "no_go")).toEqual({ value: "limited_release", clamped: true });
    expect(applyOverride("conditional_go", "conditional_go", "go")).toEqual({ value: "conditional_go", clamped: true });
    expect(applyOverride("limited_release", "conditional_go", "conditional_go")).toEqual({ value: "conditional_go", clamped: false });
    const moved = finalizeVerdict({ inputs: { ...go, sentiment: b(0.05) }, humanEvidenceAttached: false, writer: { ...writer, to: "limited_release", reason: "Value seekers turn negative [[P3]]" } });
    expect([moved.verdict.value, moved.verdict.override?.from]).toEqual(["limited_release", "conditional_go"]);
    expect(finalizeVerdict({ inputs: { ...go, sentiment: b(0.05) }, humanEvidenceAttached: false, writer: { ...writer, to: "no_go" } }).verdict.value).toBe("conditional_go");
  });

  it("requires a human-validation condition under E4 even when the writer gave others", () => {
    const product = { text: "Fix grit wear", kind: "product" as const, owner: "R&D", evidenceRefs: ["P2"] };
    expect(ensureConditions("conditional_go", [product], true).map((c) => c.kind)).toEqual(["product", "human_validation"]);
    expect(ensureConditions("no_go", [], true)).toEqual([]);
    const many = Array.from({ length: 9 }, () => product);
    const kept = ensureConditions("conditional_go", many, true);
    expect([kept.length, kept.at(-1)?.kind]).toEqual([8, "human_validation"]);
    expect(ensureConditions("go", many, false)).toHaveLength(8);
  });

  it("requires the override reason to cite a known pack item and drops unknown refs from the writer's text", () => {
    const soft = { ...go, sentiment: b(0.05) };
    const knownRefs = new Set(["P1", "N2"]);
    const condition = { text: "Fix grit [[P77]] first [[P1]]", kind: "product" as const, owner: null, evidenceRefs: ["P1", "P77", "N2"] };
    const bogus = finalizeVerdict({ inputs: soft, humanEvidenceAttached: false, knownRefs, writer: { ...writer, to: "limited_release", reason: "Value seekers turn [[P9999]]" } });
    expect([bogus.verdict.value, bogus.verdict.override, bogus.clamped]).toEqual(["conditional_go", null, true]);
    const real = finalizeVerdict({ inputs: soft, humanEvidenceAttached: false, knownRefs, writer: { to: "limited_release", reason: "Value seekers turn [[P9999]] [[N2]]", conditions: [condition], whatWouldChangeOurMind: ["A panel [[P5]] disagrees", "b"] } });
    expect([real.verdict.value, real.verdict.override?.reason, real.clamped]).toEqual(["limited_release", "Value seekers turn [[N2]]", false]);
    expect(real.verdict.conditions[0]).toEqual({ ...condition, text: "Fix grit first [[P1]]", evidenceRefs: ["P1", "N2"] });
    expect(real.verdict.whatWouldChangeOurMind[0]).toBe("A panel disagrees");
  });

  it("ignores an override whose reason cites no pack item and never lets any request exceed the ceiling", () => {
    const soft = { ...go, sentiment: b(0.05) };
    expect(finalizeVerdict({ inputs: soft, humanEvidenceAttached: false, writer: { ...writer, to: "limited_release", reason: "No citation here" } })).toMatchObject({ verdict: { value: "conditional_go", override: null }, clamped: true });
    for (const to of ["go", "conditional_go", "limited_release", "no_go"] as const) {
      for (const inputs of [go, soft, { ...go, sentiment: b(-0.5) }]) {
        const { verdict } = finalizeVerdict({ inputs, humanEvidenceAttached: false, writer: { ...writer, to, reason: "see [[P1]]", whatWouldChangeOurMind: ["x".repeat(300)] } });
        expect(verdict.value).not.toBe("go");
        expect(VerdictSchema.safeParse(verdict).success).toBe(true);
      }
    }
  });
});
