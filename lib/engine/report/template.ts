// lib/engine/report/template.ts
import type { NewReportRecord, ReportRecord, Repositories, RunGroupRecord, ScenarioRecord } from "@/lib/db/repositories";
import type { ReportSection, ReportTemplate } from "@/lib/engine/schemas";
import { REPORT_TEMPLATES } from "@/lib/templates";

/** Version of the report pipeline recorded on reports.prompt_version at creation; the assemble step keeps it. */
export const REPORT_PIPELINE_VERSION = "report@1";

/** Every section of the template, pending (API R22: sections are pre-created from the template). */
export function pendingSections(template: ReportTemplate): ReportSection[] {
  return REPORT_TEMPLATES[template].sections.map((s) => ({ id: s.id, title: s.title, status: "pending", attempts: 0, bodyMd: "", charts: [], evidence: [] }));
}

/** A queued report row for a group (the auto-report here; Phase 3's createReport builds the same row). */
export function newReportRow(input: { readonly scenario: ScenarioRecord; readonly group: RunGroupRecord; readonly template: ReportTemplate; readonly isMock: boolean; readonly compareRunGroupIds?: readonly string[]; readonly title?: string }): NewReportRecord {
  return {
    scenarioId: input.scenario.id, runGroupId: input.group.id, compareRunGroupIds: [...(input.compareRunGroupIds ?? [])], template: input.template,
    title: input.title ?? input.scenario.question, isMock: input.isMock, promptVersion: REPORT_PIPELINE_VERSION, seed: input.group.baseSeed,
  };
}

/** Inside the caller's transaction: the row, its pending sections and the `report.status` creation event. */
export async function insertQueuedReport(tx: Repositories, row: NewReportRecord): Promise<ReportRecord> {
  const report = await tx.reports.insert(row);
  for (const section of pendingSections(row.template)) await tx.reports.upsertSection(report.id, section);
  await tx.jobEvents.appendStatus({ scenarioId: report.scenarioId, refType: "report", refId: report.id, from: null, to: "queued" });
  return report;
}
