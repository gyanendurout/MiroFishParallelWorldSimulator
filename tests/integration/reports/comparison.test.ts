// tests/integration/reports/comparison.test.ts — a two-variant memo, the price readout and a retry of one failed section
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AiClient } from "@/lib/ai/types";
import type { ReportRecord } from "@/lib/db/repositories";
import type { EngineContext } from "@/lib/engine";
import { buildChartTables } from "@/lib/engine/report/charts";
import { insertQueuedReport, newReportRow } from "@/lib/engine/report/template";
import type { ReportTemplate } from "@/lib/engine/schemas";
import { eventIds, jobEvent } from "@/lib/jobs/events";
import { REPORT_TEMPLATES } from "@/lib/templates";
import { UpstreamAiError } from "@/lib/utils/errors";

import { LAUNCH_EVENT, PIPELINE_QUESTIONS, replicaSetup, reportGroup } from "../helpers/canonical";
import { createPanel, createRunGroup } from "../helpers/engine-factories";
import { createTestJobs, stepLog } from "../helpers/jobs";
import { writeReport } from "../helpers/report-job";
import { completeReplica } from "../helpers/run-replica";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

/** The first call of `section-<sectionId>` fails as after an invalid repair (no fallback); later calls pass through. */
function failingSection(ai: AiClient, sectionId: string): AiClient {
  let failed = false;
  return {
    provider: ai.provider,
    structured: async (args) => {
      if (failed || args.stepId !== `section-${sectionId}`) return ai.structured(args);
      failed = true;
      throw new UpstreamAiError("The section draft was invalid after repair.", { provider: ai.provider, reason: "output_invalid" });
    },
  };
}

async function queued(ctx: EngineContext, input: { readonly template: ReportTemplate; readonly replicas: number }): Promise<ReportRecord> {
  const { group, scenario } = await reportGroup(ctx, { replicas: input.replicas });
  return ctx.repos.transaction((tx) => insertQueuedReport(tx, newReportRow({ scenario, group, template: input.template, isMock: true })));
}

describe("reports beyond the single-variant memo", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("compares a $299 variant with the $249 baseline: paired lifts, lift tables and the comparison section", async () => {
    const setup = await replicaSetup(t.ctx, { replicas: 2 });
    const world = await t.ctx.repos.worlds.findById((await t.ctx.repos.runGroups.findById(setup.groupId))?.worldId ?? "");
    if (!world) throw new Error("no world");
    const b = await createRunGroup(t.ctx, { world, label: "$299", variables: { price: 299 }, config: { replicas: 2 }, events: [{ ...LAUNCH_EVENT, variables: { price: 299 } }] });
    for (const runId of [...setup.runIds, ...b.runs.map((r) => r.id)]) await completeReplica(t.ctx, runId);
    const [groupA, scenario] = [await t.ctx.repos.runGroups.findById(setup.groupId), await t.ctx.repos.scenarios.findById(world.scenarioId)];
    if (!groupA || !scenario) throw new Error("setup failed");
    const report = await t.ctx.repos.transaction((tx) => insertQueuedReport(tx, newReportRow({ scenario, group: groupA, template: "launch_pricing_memo", isMock: true, compareRunGroupIds: [b.group.id] })));
    await writeReport(t.ctx, report.id);
    const done = await t.ctx.repos.reports.findById(report.id);
    const pack = done?.evidencePack;
    if (!pack) throw new Error("no evidence pack");
    expect([done?.status, pack.groups.map((g) => [g.letter, g.label, g.paired])]).toEqual(["ready", [["A", "$249", true], ["B", "$299", true]]]);
    expect(pack.lifts.length).toBeGreaterThan(0);
    expect(pack.lifts.every((l) => l.variant === "B" && l.paired)).toBe(true);
    const liftTables = Object.values(buildChartTables(pack)).filter((x) => x.key.startsWith("lift:"));
    expect(liftTables.length > 0 && liftTables.every((x) => x.points.map((pt) => pt.x).join() === "B")).toBe(true);
    expect([done?.sections.find((s) => s.id === "comparison")?.status, ["A", "B"].includes(pack.verdictInputs?.evaluatedLetter ?? "")]).toEqual(["ok", true]);
  });

  it("writes the Price Sensitivity Readout from a completed panel, with PSM and demand tables", async () => {
    const { group, scenario, runIds } = await reportGroup(t.ctx, { replicas: 1 });
    const panel = await createPanel(t.ctx, { runId: runIds[0] ?? "", runGroupId: group.id, selection: { kind: "all" }, questions: PIPELINE_QUESTIONS });
    const jobs = createTestJobs(t);
    await jobs.enqueue(jobEvent("interview/panel.requested", { interviewId: panel.id }, eventIds.panel(panel.id, 1)));
    await jobs.drain();
    const report = await t.ctx.repos.transaction((tx) => insertQueuedReport(tx, newReportRow({ scenario, group, template: "price_sensitivity", isMock: true })));
    await writeReport(t.ctx, report.id);
    const done = await t.ctx.repos.reports.findById(report.id);
    if (!done?.evidencePack) throw new Error("no evidence pack");
    expect([done.status, done.verdict, done.sections.every((s) => s.status === "ok")]).toEqual(["ready", null, true]);
    const keys = Object.keys(buildChartTables(done.evidencePack)).filter((k) => k.startsWith("psm:") || k.startsWith("gg:"));
    expect(keys.map((k) => k.split(":")[2]).toSorted()).toEqual(["bargain", "demand", "gettingExpensive", "revenue", "tooCheap", "tooExpensive"]);
  });

  it("retries only the failed section of a partial report and keeps the evidence pack", async () => {
    const report = await queued(t.ctx, { template: "launch_pricing_memo", replicas: 2 });
    const first = createTestJobs({ ctx: { ...t.ctx, ai: failingSection(t.ctx.ai, "risks") }, db: t.db });
    await first.enqueue(jobEvent("report/generate.requested", { reportId: report.id }, eventIds.report(report.id, 1)));
    await first.drain();
    const partial = await t.ctx.repos.reports.findById(report.id);
    expect([partial?.status, partial?.sections.filter((s) => s.status !== "ok").map((s) => s.id)]).toEqual(["partial", ["risks"]]);
    const retry = createTestJobs(t); // R25 only sends the event; evidence-pack moves partial → generating
    await retry.enqueue(jobEvent("report/generate.requested", { reportId: report.id, sectionIds: ["risks"] }, eventIds.report(report.id, 2)));
    await retry.drain();
    const done = await t.ctx.repos.reports.findById(report.id);
    const steps = await stepLog(t, "report", report.id, "step.started");
    expect([done?.status, done?.evidenceHash, done?.sections.find((s) => s.id === "risks")?.attempts]).toEqual(["ready", partial?.evidenceHash, 2]);
    expect(steps.slice(steps.lastIndexOf("evidence-pack"))).toEqual(["evidence-pack", "section-risks", "summary-and-predictions", "assemble"]);
    // The section steps' drafts stay; summary-and-predictions rewrites the writtenLast sections over the completed set.
    const others = REPORT_TEMPLATES.launch_pricing_memo.sections.filter((s) => !s.deterministic && !s.writtenLast && s.id !== "risks").map((s) => s.id);
    const bodies = (r: ReportRecord | null) => others.map((id) => r?.sections.find((s) => s.id === id)?.bodyMd);
    expect(bodies(done)).toEqual(bodies(partial));
  });
});
