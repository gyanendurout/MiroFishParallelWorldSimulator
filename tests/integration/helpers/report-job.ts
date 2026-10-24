// tests/integration/helpers/report-job.ts — the generate-report job's step order (D22) without a driver
import { stepNames } from "@/lib/engine/calls";
import type { EngineContext, StepResult } from "@/lib/engine/context";
import { assembleStep } from "@/lib/engine/report/assemble";
import { evidencePackStep } from "@/lib/engine/report/evidence";
import { sectionPlan, sectionStep } from "@/lib/engine/report/sections";
import { summaryStep } from "@/lib/engine/report/summary";

/** What the driver does with a step result: its events go to job_events (the audit reads some of them back). */
async function record(ctx: EngineContext, reportId: string, stepId: string, result: StepResult): Promise<void> {
  const report = await ctx.repos.reports.findHeader(reportId);
  if (!report) throw new Error("report vanished");
  for (const e of result.events) await ctx.repos.jobEvents.append({ scenarioId: report.scenarioId, refType: "report", refId: reportId, stepId, level: e.level, code: e.code, message: e.message, data: e.data });
}

export async function writeReport(ctx: EngineContext, reportId: string, options: { readonly rebuild?: boolean; readonly sectionCtx?: (id: string) => EngineContext } = {}): Promise<string[]> {
  const steps: string[] = [stepNames.evidencePack];
  await record(ctx, reportId, stepNames.evidencePack, await evidencePackStep(ctx, { reportId, rebuild: options.rebuild ?? true }));
  const report = await ctx.repos.reports.findById(reportId);
  const plan = sectionPlan(report?.template ?? "launch_pricing_memo");
  for (const id of [...plan.first, ...plan.second]) {
    steps.push(stepNames.section(id));
    await record(ctx, reportId, stepNames.section(id), await sectionStep(options.sectionCtx?.(id) ?? ctx, { reportId, sectionId: id }));
  }
  steps.push(stepNames.summary, stepNames.assemble);
  await record(ctx, reportId, stepNames.summary, await summaryStep(ctx, { reportId }));
  await record(ctx, reportId, stepNames.assemble, await assembleStep(ctx, { reportId }));
  return steps;
}
