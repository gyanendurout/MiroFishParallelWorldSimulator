// tests/integration/reports/summary.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { StructuredCallArgs, StructuredCallResult } from "@/lib/ai/types";
import type { EngineContext } from "@/lib/engine/context";
import { assembleStep } from "@/lib/engine/report/assemble";
import { evidencePackStep } from "@/lib/engine/report/evidence";
import { INSUFFICIENT_EVIDENCE_CONDITION } from "@/lib/engine/report/verdict";
import { sectionPlan, sectionStep } from "@/lib/engine/report/sections";
import { summaryStep } from "@/lib/engine/report/summary";
import { insertQueuedReport, newReportRow } from "@/lib/engine/report/template";
import type { ReportSummary, ReportTemplate, VerdictValue } from "@/lib/engine/schemas";

import { reportGroup } from "../helpers/canonical";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("summary-and-predictions step (mock; ENGINE §17.4–§17.5)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  async function drafted(template: ReportTemplate): Promise<string> {
    const { group, scenario } = await reportGroup(t.ctx, { replicas: 1 });
    const id = (await t.ctx.repos.transaction((tx) => insertQueuedReport(tx, newReportRow({ scenario, group, template, isMock: true })))).id;
    await evidencePackStep(t.ctx, { reportId: id, rebuild: true });
    const plan = sectionPlan(template);
    for (const sectionId of [...plan.first, ...plan.second]) await sectionStep(t.ctx, { reportId: id, sectionId });
    return id;
  }

  it("writes the capped verdict, the predictions section and the title; an open compliance condition keeps it below go", async () => {
    const id = await drafted("launch_pricing_memo");
    const risks = (await t.ctx.repos.reports.findById(id))?.sections.find((s) => s.id === "risks");
    if (!risks) throw new Error("no risks section");
    await t.ctx.repos.reports.upsertSection(id, { ...risks, complianceConditions: [{ text: "Approval pending", open: true }] });
    const out = await summaryStep(t.ctx, { reportId: id });
    const report = await t.ctx.repos.reports.findById(id);
    expect([out.summary.clamped, out.events.map((e) => e.code)]).toEqual([false, ["report.summary_written"]]);
    expect(["conditional_go", "limited_release", "no_go"]).toContain(report?.verdict?.value);
    expect(report?.verdict?.evidenceTable.length).toBeGreaterThanOrEqual(2);
    expect(report?.verdict?.conditions.some((c) => c.kind === "human_validation") || report?.verdict?.value === "no_go").toBe(true);
    expect(report?.predictions.length).toBeGreaterThanOrEqual(4);
    expect(report?.title).toContain("Kestrel");
    const byId = new Map(report?.sections.map((s) => [s.id, s]));
    expect([byId.get("verdict")?.status, byId.get("executive-summary")?.status, byId.get("predictions")?.status]).toEqual(["ok", "ok", "ok"]);
    expect(byId.get("verdict")?.verdict?.value).toBe(report?.verdict?.value);
    expect(byId.get("predictions")?.bodyMd).toContain("| Purchase intent | A |");
    expect(out.progress).toMatchObject({ phase: "summary", done: 10, total: 11 });
  });

  it("writes a bottom line and no verdict for a template without one", async () => {
    const id = await drafted("market_pulse");
    await summaryStep(t.ctx, { reportId: id });
    const report = await t.ctx.repos.reports.findById(id);
    expect([report?.verdict, report?.bottomLine?.text.length !== 0]).toEqual([null, true]);
    expect(report?.sections.find((s) => s.id === "bottom-line")?.bodyMd).toContain(report?.bottomLine?.text ?? "?");
  });

  /** The mock writer, except that its verdict draft asks for `to` with `reason` (the mock itself never asks for a move). */
  const movingWriter = (to: VerdictValue, reason: string): EngineContext => ({
    ...t.ctx,
    ai: {
      provider: t.ctx.ai.provider,
      structured: async <W, T>(args: StructuredCallArgs<W, T>): Promise<StructuredCallResult<T>> => {
        const out = await t.ctx.ai.structured(args);
        if (args.purpose !== "report_summary") return out;
        const value = out.value as ReportSummary;
        return { ...out, value: { ...value, verdict: value.verdict ? { ...value.verdict, value: to, overrideReason: reason } : null } as T };
      },
    },
  });

  it("refuses a move whose reason cites no pack item, logs it and records clamped in the audit", async () => {
    const id = await drafted("launch_pricing_memo");
    const out = await summaryStep(movingWriter("no_go", "Collapse ahead [[P9999]]"), { reportId: id });
    expect([out.summary.clamped, out.events.map((e) => e.code)]).toEqual([true, ["report.summary_written", "report.verdict_clamped"]]);
    const report = await t.ctx.repos.reports.findById(id);
    expect([report?.verdict?.override, report?.verdict?.value === "no_go" && report.verdict.ruleValue !== "no_go"]).toEqual([null, false]);
    for (const e of out.events) await t.ctx.repos.jobEvents.append({ scenarioId: report?.scenarioId ?? "", refType: "report", refId: id, level: e.level, code: e.code, message: e.message, data: e.data });
    await assembleStep(t.ctx, { reportId: id });
    expect((await t.ctx.repos.reports.findById(id))?.audit?.verdict?.clamped).toBe(true);
  });

  it("gives conditional_go with the insufficient-evidence condition when the pack has no usable medians", async () => {
    const id = await drafted("launch_pricing_memo");
    const pack = (await t.ctx.repos.reports.findById(id))?.evidencePack;
    if (!pack?.verdictInputs) throw new Error("no verdict inputs");
    const empty = { median: null, p10: null, p90: null, n: 0 };
    await t.ctx.repos.reports.update(id, { evidencePack: { ...pack, verdictInputs: { ...pack.verdictInputs, sentiment: empty, negShare: empty, intentDelta: empty } } });
    await summaryStep(t.ctx, { reportId: id });
    const verdict = (await t.ctx.repos.reports.findById(id))?.verdict;
    expect(verdict?.value).toBe("conditional_go");
    expect(verdict?.conditions.map((c) => c.text)).toContain(INSUFFICIENT_EVIDENCE_CONDITION);
  });
});
