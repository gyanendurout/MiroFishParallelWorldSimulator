// tests/integration/reports/report.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { EngineContext } from "@/lib/engine/context";
import { assembleStep, failReport } from "@/lib/engine/report/assemble";
import { evidencePackStep } from "@/lib/engine/report/evidence";
import { sectionStep } from "@/lib/engine/report/sections";
import { summaryStep } from "@/lib/engine/report/summary";
import { insertQueuedReport, newReportRow } from "@/lib/engine/report/template";
import type { ReportTemplate } from "@/lib/engine/schemas";
import { MOCK_MODE_LABEL, REPORT_TEMPLATES, SYNTHETIC_EVIDENCE_LABEL } from "@/lib/templates";
import { UpstreamAiError } from "@/lib/utils/errors";

import { reportGroup } from "../helpers/canonical";
import { writeReport } from "../helpers/report-job";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

const USD_PER_CALL = 0.001;

describe("generate-report steps (mock; ENGINE §17, §21.2 invariant 8)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine({ usdPerCall: USD_PER_CALL });
  });
  afterAll(async () => t.close());

  const queued = async (template: ReportTemplate, replicas: number) => {
    const { group, scenario } = await reportGroup(t.ctx, { replicas });
    const report = await t.ctx.repos.transaction((tx) => insertQueuedReport(tx, newReportRow({ scenario, group, template, isMock: true })));
    return { report, group };
  };
  const statusEvents = async (id: string) => (await t.ctx.repos.jobEvents.list({ refType: "report", refId: id, limit: 100 })).filter((e) => e.code === "report.status").map((e) => e.data);

  it("writes every memo section, caps the verdict, validates ≥ 10 quotes, charges the report and exports Markdown", async () => {
    const { report, group } = await queued("launch_pricing_memo", 2);
    const groupCost = (await t.ctx.repos.runGroups.findById(group.id))?.costUsd;
    const steps = await writeReport(t.ctx, report.id);
    expect(steps[0]).toBe("evidence-pack");
    expect(steps.slice(-2)).toEqual(["summary-and-predictions", "assemble"]);
    const done = await t.ctx.repos.reports.findById(report.id);
    expect(done?.status).toBe("ready");
    expect(done?.sections.map((s) => s.id)).toEqual(REPORT_TEMPLATES.launch_pricing_memo.sections.map((s) => s.id));
    expect(done?.sections.every((s) => s.status === "ok" && s.bodyMd.length > 0)).toBe(true);
    expect(["conditional_go", "limited_release", "no_go"]).toContain(done?.verdict?.value);
    const quoted = new Set((done?.sections ?? []).flatMap((s) => [...s.bodyMd.matchAll(/["“][^"”\n]+["”]\s*\[\[(P\d+)\]\]/g)].map((m) => m[1])));
    expect(quoted.size).toBeGreaterThanOrEqual(10);
    expect(done?.sections.find((s) => s.id === "methodology")?.bodyMd).toContain(SYNTHETIC_EVIDENCE_LABEL);
    expect([done?.markdown?.includes(SYNTHETIC_EVIDENCE_LABEL), done?.markdown?.includes(MOCK_MODE_LABEL), done?.markdown?.includes("[[P")]).toEqual([true, true, false]);
    expect(done?.markdown).toMatch(/\[post [0-9a-f]{4}\]/);
    const audit = done?.audit;
    expect(audit?.citations.kept).toBeGreaterThanOrEqual(10);
    expect(audit?.numericOnly.length).toBeGreaterThan(0);
    expect([audit?.evidence.hash, audit?.models, audit?.isMock, audit?.verdict?.final, audit?.verdict?.clamped]).toEqual([done?.evidenceHash, { writer: "mock", analyst: "mock" }, true, done?.verdict?.value, false]);
    expect(audit?.sections.map((s) => s.id)).toEqual(REPORT_TEMPLATES.launch_pricing_memo.sections.map((s) => s.id));
    expect(audit?.sections.find((s) => s.id === "timeline")?.costUsd).toBeCloseTo(USD_PER_CALL, 9);
    expect(done?.predictions.length).toBeGreaterThanOrEqual(4);
    expect(done?.sections.find((s) => s.id === "price-value")?.bodyMd.toLowerCase()).toContain("no panel run");
    expect(done?.sections.find((s) => s.id === "comparison")?.bodyMd.toLowerCase()).toContain("single variant");
    const ledger = await t.ctx.repos.llmCalls.sumByRef({ refType: "report", refId: report.id });
    expect([done?.costUsd, audit?.cost.reportUsd, ledger.calls]).toEqual([ledger.costUsd, ledger.costUsd, 9]);
    expect((await t.ctx.repos.runGroups.findById(group.id))?.costUsd).toBe(groupCost);
    expect(await statusEvents(report.id)).toEqual([{ from: null, to: "queued" }, { from: "queued", to: "generating" }, { from: "generating", to: "ready" }]);
  });

  it.each(["market_pulse", "concept_claims", "price_sensitivity"] satisfies ReportTemplate[])("writes every %s section in mock mode", async (template) => {
    const { report } = await queued(template, 1);
    await writeReport(t.ctx, report.id);
    const done = await t.ctx.repos.reports.findById(report.id);
    expect([done?.status, done?.verdict, done?.bottomLine !== null]).toEqual(["ready", null, true]);
    expect(done?.sections.map((s) => s.id)).toEqual(REPORT_TEMPLATES[template].sections.map((s) => s.id));
    expect(done?.sections.every((s) => s.status === "ok")).toBe(true);
    expect(done?.markdown).toContain(`**Bottom line:** ${done?.bottomLine?.text ?? "?"}`);
  });

  it("ends partial when a section fails, and a retry of that section (pack kept) completes the report", async () => {
    const { report } = await queued("launch_pricing_memo", 1);
    const down: EngineContext = { ...t.ctx, ai: { provider: "mock", structured: () => Promise.reject(new UpstreamAiError("down", { provider: "mock", reason: "provider_unavailable" })) } };
    await writeReport(t.ctx, report.id, { sectionCtx: (id) => (id === "competitive" ? down : t.ctx) });
    const partial = await t.ctx.repos.reports.findById(report.id);
    expect([partial?.status, partial?.sections.find((s) => s.id === "competitive")?.status]).toEqual(["partial", "failed"]);
    expect(partial?.markdown).toContain("_This section could not be written._");
    expect(partial?.audit?.sections.find((s) => s.id === "competitive")?.status).toBe("failed");
    const hash = partial?.evidenceHash;
    expect((await evidencePackStep(t.ctx, { reportId: report.id, rebuild: false })).summary.hash).toBe(hash);
    await sectionStep(t.ctx, { reportId: report.id, sectionId: "competitive" });
    await summaryStep(t.ctx, { reportId: report.id });
    await assembleStep(t.ctx, { reportId: report.id });
    const done = await t.ctx.repos.reports.findById(report.id);
    expect([done?.status, done?.sections.find((s) => s.id === "competitive")?.attempts, done?.evidenceHash]).toEqual(["ready", 2, hash]);
    expect((await statusEvents(report.id)).map((e) => (e as { to: string }).to)).toEqual(["queued", "generating", "partial", "generating", "ready"]);
  });

  it("failReport moves a generating or queued report to failed once and leaves a ready one alone", async () => {
    const { report } = await queued("market_pulse", 1);
    await failReport(t.ctx, { reportId: report.id, error: { code: "INTERNAL", message: "boom" } });
    expect((await t.ctx.repos.reports.findById(report.id))).toMatchObject({ status: "failed", error: { code: "INTERNAL", message: "boom" } });
    await failReport(t.ctx, { reportId: report.id, error: { code: "INTERNAL", message: "again" } });
    expect((await statusEvents(report.id)).map((e) => (e as { to: string }).to)).toEqual(["queued", "failed"]);
    const second = (await queued("market_pulse", 1)).report;
    await evidencePackStep(t.ctx, { reportId: second.id, rebuild: true });
    await failReport(t.ctx, { reportId: second.id, error: { code: "UPSTREAM_AI", message: "x" } });
    expect((await t.ctx.repos.reports.findById(second.id))?.status).toBe("failed");
    await failReport(t.ctx, { reportId: "00000000-0000-7000-8000-000000000000", error: { code: "INTERNAL", message: "x" } });
  });
});
