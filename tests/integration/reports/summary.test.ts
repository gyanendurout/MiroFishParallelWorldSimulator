// tests/integration/reports/summary.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { evidencePackStep } from "@/lib/engine/report/evidence";
import { sectionPlan, sectionStep } from "@/lib/engine/report/sections";
import { summaryStep } from "@/lib/engine/report/summary";
import { insertQueuedReport, newReportRow } from "@/lib/engine/report/template";
import type { ReportTemplate } from "@/lib/engine/schemas";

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
    expect([out.summary.clamped, out.events]).toEqual([false, []]);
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
});
