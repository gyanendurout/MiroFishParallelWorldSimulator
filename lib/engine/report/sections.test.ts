import { describe, expect, it } from "vitest";

import { normalizeReportSection, type ReportSectionDraftLLM } from "@/lib/engine/schemas";
import { EVIDENCE_GRADE_LABEL, MOCK_MODE_LABEL, REPORT_TEMPLATES, SYNTHETIC_EVIDENCE_LABEL } from "@/lib/templates";
import { evidencePack } from "@/tests/helpers/records";

import { chartContext } from "./charts";
import { sectionBrief } from "./section-briefs";
import { sectionEvidence } from "./section-inputs";
import { methodologyBlock, refineSection, sectionPlan } from "./sections";

const raw: ReportSectionDraftLLM = {
  bodyMd: "Intent rises. <script>x</script>", evidence: [{ ref: "P1", quote: "the grit on this paddle wore down" }, { ref: "P2", quote: "invented words" }, { ref: "P99", quote: null }],
  charts: [{ id: "Intent Path!", type: "trajectory", title: "Intent climbs", caption: "c", series: [{ key: "A:intentMean", label: "$249", band: true }], x: { kind: "round", label: "Round" }, y: { label: "Intent", unit: "score", min: 0, max: 1 } }],
  risks: [{ title: "Backlash", description: "Too pricey", letter: "C", probability: "low", probabilityValue: 0.7, impact: "severe", proximity: "immediate", recoverability: "hard", leadingIndicator: "neg share", mitigation: "explain" }],
  recommendations: [{ text: "Hold $249", expectedEffect: "+intent", confidence: 1.4, basisSectionId: "nope" }, { text: "Fix grit", expectedEffect: "-neg", confidence: 0.5, basisSectionId: "risks" }],
  complianceConditions: [{ text: "  Certification pending ", open: true }],
};

describe("report sections (ENGINE §17.2–§17.3)", () => {
  it("splits the writer sections into the parallel wave and the ones that read the drafts (D22)", () => {
    expect(sectionPlan("launch_pricing_memo")).toEqual({ first: ["timeline", "segments", "price-value", "narratives", "competitive", "risks", "comparison"], second: ["recommendations"] });
    expect(sectionPlan("concept_claims").second).toEqual(["diagnostics"]);
    expect(sectionPlan("market_pulse").second).toEqual([]);
  });

  it("refines Phase 1's normalised section: checked quotes, known letters and basis sections", () => {
    const pack = evidencePack();
    const { section, droppedCharts } = normalizeReportSection(raw, { id: "risks", title: "Risks", attempts: 1, postRefs: new Map(pack.posts.map((p) => [p.ref, p.postId])), charts: chartContext(pack, "n = 12 agents × 3 replicas, Day 1") });
    const out = refineSection(section, { pack, sectionIds: ["risks", "timeline"] });
    expect([out.charts.map((c) => c.id), droppedCharts]).toEqual([["intent-path"], []]);
    expect(out.evidence).toEqual([{ ref: "P1", postId: pack.posts[0]?.postId, quote: "the grit on this paddle wore down" }]);
    expect(out.risks?.[0]).toMatchObject({ letter: "A", probability: "high", probabilityValue: 0.7, proximityDays: 1 });
    expect(out.recommendations?.map((r) => [r.rank, r.basisSectionId, r.confidence])).toEqual([[1, "risks", 1], [2, "risks", 0.5]]);
    expect([out.complianceConditions, out.status, out.bodyMd.includes("<script>")]).toEqual([[{ text: "Certification pending", open: true }], "ok", false]);
  });

  it("keeps a known risk letter and leaves sections without risks or recommendations unchanged", () => {
    const pack = evidencePack();
    const { section } = normalizeReportSection({ ...raw, risks: [{ ...raw.risks[0], letter: "B" } as ReportSectionDraftLLM["risks"][number]], recommendations: [] }, { id: "risks", title: "Risks", attempts: 1, postRefs: new Map(), charts: chartContext(pack, "b") });
    expect(refineSection(section, { pack, sectionIds: ["risks"] }).risks?.[0]?.letter).toBe("B");
    const bare = { id: "timeline", title: "T", status: "ok" as const, attempts: 1, bodyMd: "x", charts: [], evidence: [] };
    expect(refineSection(bare, { pack, sectionIds: [] })).toEqual(bare);
  });

  it("renders the methodology block with the mandatory labels (ENGINE §17.7) and the numeric-only comparison", () => {
    const block = methodologyBlock(evidencePack(), { isMock: true, models: { writer: "mock", analyst: "mock" } });
    expect([block.includes(SYNTHETIC_EVIDENCE_LABEL), block.includes(EVIDENCE_GRADE_LABEL), block.includes(MOCK_MODE_LABEL)]).toEqual([true, true, true]);
    expect(block).toContain("A full model 0.30 vs numeric-only 0.25");
    const live = methodologyBlock(evidencePack(), { isMock: false, models: null });
    expect([live.includes(MOCK_MODE_LABEL), live.includes("Models:")]).toEqual([false, false]);
  });

  it("renders only the inputs a section names, with fallbacks for empty parts", () => {
    const pack = evidencePack();
    const def = REPORT_TEMPLATES.launch_pricing_memo.sections.find((s) => s.id === "price-value");
    if (!def) throw new Error("missing def");
    expect(sectionEvidence(def, pack, []).map((e) => e.name)).toEqual(["panels", "lifts"]);
    expect(sectionEvidence(def, evidencePack({ panels: [], lifts: [] }), []).map((e) => e.text)).toEqual(["no panel run", "single variant"]);
    const recs = REPORT_TEMPLATES.launch_pricing_memo.sections.find((s) => s.id === "recommendations");
    if (!recs) throw new Error("missing def");
    const drafts = [{ id: "timeline", title: "T", status: "ok" as const, attempts: 1, bodyMd: "Intent rose.", charts: [], evidence: [] }, { id: "risks", title: "R", status: "failed" as const, attempts: 1, bodyMd: "", charts: [], evidence: [] }];
    expect(sectionEvidence(recs, pack, drafts)[0]?.text).toBe("timeline: Intent rose.");
    expect(sectionBrief(def)).toContain("no panel run");
    expect(sectionBrief({ ...def, id: "unknown-x", title: "X" })).toBe('Write the "X" section from: panels, lifts.');
  });
});
