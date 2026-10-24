import { describe, expect, it } from "vitest";

import type { ReportRecord } from "@/lib/db/repositories";
import type { ReportAudit } from "@/lib/engine/schemas";
import { EVIDENCE_GRADE_LABEL, MOCK_MODE_LABEL, SYNTHETIC_EVIDENCE_LABEL } from "@/lib/templates";
import { evidencePack } from "@/tests/helpers/records";

import { renderReportMarkdown, withPrintedMarkers } from "./markdown";

const pack = evidencePack();
const report: ReportRecord = {
  id: "r", scenarioId: "s", runGroupId: "g-A", compareRunGroupIds: ["g-B"], template: "launch_pricing_memo", status: "ready", title: "Kestrel Apex Foam: Conditional go ($249)",
  sections: [
    { id: "timeline", title: "How the conversation evolved", status: "ok", attempts: 1, bodyMd: 'Intent rises. > "the grit on this paddle wore down" [[P1]] as [[N1]] grows.', charts: [{ id: "intent", type: "trajectory", title: "Intent climbs", caption: "Median and band", series: [{ key: "A:intentMean", label: "$249", band: true }], x: { kind: "round", label: "Round" }, y: { label: "Intent", unit: "score" }, base: "n = 12 agents × 3 replicas, Day 1" }], evidence: [{ ref: "P1", postId: pack.posts[0]?.postId ?? "", quote: "the grit" }] },
    { id: "risks", title: "Risks", status: "ok", attempts: 1, bodyMd: "Two risks.", charts: [], evidence: [], risks: [{ title: "Grit | wear", description: "d", letter: "A", probability: "medium", probabilityValue: 0.4, impact: "high", proximity: "near", proximityDays: 3, recoverability: "moderate", leadingIndicator: "neg share", mitigation: "warranty" }], recommendations: [{ rank: 1, text: "Hold $249", expectedEffect: "+intent", confidence: 0.5, basisSectionId: "risks" }], complianceConditions: [{ text: "Approval pending", open: true }] },
    { id: "competitive", title: "Competitive context", status: "failed", attempts: 2, bodyMd: "", charts: [], evidence: [] },
    { id: "methodology", title: "Methodology", status: "ok", attempts: 1, bodyMd: `This is ${SYNTHETIC_EVIDENCE_LABEL}.`, charts: [], evidence: [] },
  ],
  predictions: [], verdict: null, bottomLine: null, evidencePack: pack, evidenceHash: "h", audit: null, markdown: null, progress: null, isMock: true, humanEvidenceAttached: false, modelIds: {}, promptVersion: "report@1",
  seed: 1, costUsd: 0, error: null, requestId: null, startedAt: null, completedAt: null, createdAt: new Date("2026-10-18T12:00:00.000Z"), updatedAt: new Date("2026-10-18T12:00:00.000Z"),
};
const audit: ReportAudit = {
  evidence: { ...pack.stats, hash: "h" }, models: { writer: "mock", analyst: "mock" }, promptVersions: {}, seeds: [], sections: [], citations: { kept: 11, dropped: 2, droppedRefs: [] }, charts: { kept: 1, dropped: [] },
  verdict: { rule: "go", final: "conditional_go", ceilingApplied: true, override: null, clamped: true }, numericOnly: [], timing: { startedAt: "2026-10-18T12:00:00.000Z", completedAt: "2026-10-18T12:01:00.000Z", elapsedMs: 60000 },
  cost: { reportUsd: 0.5, simulationUsd: 0.25, totalUsd: 0.75 }, isMock: true,
};

describe("renderReportMarkdown (ENGINE §17.9, FR-EXP-01)", () => {
  const md = renderReportMarkdown({ report, question: "Is a $249 price supportable?" });

  it("writes the header, numbered sections, the labels verbatim and the mock marker", () => {
    expect(md.split("\n")[0]).toBe("# Kestrel Apex Foam: Conditional go ($249)");
    expect(md).toContain("Simulated · Launch & Pricing Decision Memo · Is a $249 price supportable? · 2026-10-18 · Mock mode");
    expect(md).toContain("## 1. How the conversation evolved");
    expect(md).toContain("## 3. Competitive context\n\n_This section could not be written._");
    expect([md.includes(SYNTHETIC_EVIDENCE_LABEL), md.includes(EVIDENCE_GRADE_LABEL), md.includes(MOCK_MODE_LABEL)]).toEqual([true, true, true]);
  });

  it("prints markers as last-4-hex short ids, one table per chart, risk tables and an appendix of cited posts", () => {
    expect(md).toContain("[post 0001]");
    expect(md).toContain("[narrative N1]");
    expect(md).not.toContain("[[P1]]");
    expect(md.match(/\*\*Figure \d+\./g)).toHaveLength(1);
    expect(md).toContain("| Round | $249 (median) | $249 (10–90%) |");
    expect(md).toContain("| 0 | 0.30 | 0.28–0.32 |");
    expect(md).toContain("*Base: n = 12 agents × 3 replicas, Day 1*");
    expect(md).toContain("| Grit \\| wear | A | medium (0.40) |");
    expect(md).toContain("| 1 | Hold $249 | +intent | 50% |");
    expect(md).toContain("| Approval pending | open |");
    expect(md).toContain("## Cited posts");
    expect(md).toContain(`| P1 | ${pack.posts[0]?.postId} | @agent0 | IMP | Day 1 · 10:00 |`);
    expect(md).not.toContain("| P2 |");
  });

  it("shows the verdict or bottom line and the audit summary, without the mock label in live mode", () => {
    const verdict = { value: "conditional_go", label: "Conditional go", ruleValue: "go", ceilingApplied: true, override: null, evidenceGrade: "E4", evaluatedLetter: "A", conditions: [], evidenceTable: [], whatWouldChangeOurMind: [] } as unknown as ReportRecord["verdict"];
    const live = renderReportMarkdown({ report: { ...report, isMock: false, verdict, audit }, question: "Q" });
    expect(live).toContain("**Verdict: Conditional go** · evidence grade E4 (synthetic)");
    expect(live).toContain("Citations kept: 11; dropped: 2.");
    expect(live).toContain("a writer move was refused");
    expect(live).toContain("total $0.7500");
    expect([live.includes(MOCK_MODE_LABEL), live.includes(SYNTHETIC_EVIDENCE_LABEL)]).toEqual([false, true]);
    expect(renderReportMarkdown({ report: { ...report, bottomLine: { text: "Directional.", confidence: 0.5 } }, question: "Q" })).toContain("**Bottom line:** Directional.");
    expect(renderReportMarkdown({ report: { ...report, evidencePack: null }, question: "Q" })).not.toContain("## Cited posts");
  });

  it("escapes backslashes, pipes and angle brackets in table cells and prints markers inside them", () => {
    const risky = { ...report, sections: [{ ...report.sections[1], risks: [{ ...(report.sections[1]?.risks?.[0] ?? ({} as never)), title: "a\\|b <b>", mitigation: "see [[P1]]" }] }] } as ReportRecord;
    const out = renderReportMarkdown({ report: risky, question: "Q" });
    expect(out).toContain("| a\\\\\\|b &lt;b> |");
    expect(out).toContain("| see [post 0001] |");
  });

  it("leaves unknown post markers as they are", () => {
    expect(withPrintedMarkers("x [[P99]] y", pack)).toBe("x [[P99]] y");
    expect(withPrintedMarkers("x [[P1]]", null)).toBe("x [[P1]]");
  });
});
