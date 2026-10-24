import { describe, expect, it } from "vitest";

import type { ReportSection } from "@/lib/engine/schemas";
import { evidencePack } from "@/tests/helpers/records";

import { checkStructuredFields } from "./structured-citations";

const pack = evidencePack();
const posts = pack.posts.map((p) => ({ ref: p.ref, postId: p.postId, content: p.content, engagement: p.engagement }));
const risk = { title: "Grit wear", description: 'Players say "the grit on this paddle wore down" [[P1]]', letter: "A" as const, probability: "medium" as const, probabilityValue: 0.4, impact: "high" as const, proximity: "near" as const, proximityDays: 3, recoverability: "moderate" as const, leadingIndicator: "neg share", mitigation: "Warranty [[P99]]" };
const section: ReportSection = {
  id: "risks", title: "Risks", status: "ok", attempts: 1, bodyMd: "", evidence: [], risks: [risk],
  charts: [{ id: "c1", type: "trajectory", title: 'Users "love it" [[P2]]', caption: "Band [[N1]]", series: [{ key: "A:intentMean", label: "A", band: true }], x: { kind: "round", label: "Round" }, y: { label: "Intent", unit: "score" }, base: "b" }],
  recommendations: [{ rank: 1, text: "[[P5]]", expectedEffect: "Fewer complaints", confidence: 0.5, basisSectionId: "risks" }],
  complianceConditions: [{ text: "Approval pending [[P3]]", open: true }],
};

describe("citation checks of short writer fields (ENGINE §17.6)", () => {
  it("keeps verified quotes and known markers, drops unknown markers, and leaves a mismatched quote unattributed", () => {
    const out = checkStructuredFields(section, posts, pack);
    expect(out.section.risks?.[0]?.description).toBe(risk.description);
    expect(out.section.risks?.[0]?.mitigation).toBe("Warranty");
    expect(out.section.charts[0]?.title).toBe('Users "love it"');
    expect(out.section.charts[0]?.caption).toBe("Band [[N1]]");
    expect(out.section.recommendations?.[0]?.text).toBe("[[P5]]");
    expect(out.section.complianceConditions?.[0]?.text).toBe("Approval pending [[P3]]");
    expect(out.dropped.map((d) => [d.ref, d.reason])).toEqual([["P2", "text_mismatch"], ["P99", "unknown_ref"]]);
  });

  it("falls back to a placeholder when nothing is left and leaves sections without structured fields alone", () => {
    const bad = { ...section, charts: [], risks: [], recommendations: [{ ...section.recommendations?.[0], text: '"made up" [[P1]]' } as NonNullable<ReportSection["recommendations"]>[number]], complianceConditions: [{ text: "[[P77]]", open: false }] };
    const out = checkStructuredFields(bad, posts, pack);
    expect(out.section.recommendations?.[0]?.text).toBe('"made up"');
    expect(out.section.complianceConditions?.[0]?.text).toBe("Compliance condition");
    const plain = { id: "timeline", title: "T", status: "ok" as const, attempts: 1, bodyMd: "x", charts: [], evidence: [] };
    expect(checkStructuredFields(plain, posts, pack).section).toEqual(plain);
  });
});
