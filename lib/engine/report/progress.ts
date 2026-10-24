// lib/engine/report/progress.ts — the JobProgress a generate-report step returns (the driver stores it with reports.setProgress)
import type { ReportTemplate } from "@/lib/engine/schemas";
import { REPORT_TEMPLATES } from "@/lib/templates";

export type ReportPhase = "evidence-pack" | "sections" | "summary" | "assemble";

/** Writer section steps of a template (ENGINE §17.2): neither deterministic nor written last. */
export function writerSectionIds(template: ReportTemplate): string[] {
  return REPORT_TEMPLATES[template].sections.filter((s) => !s.deterministic && !s.writtenLast).map((s) => s.id);
}

/** Steps: evidence-pack + one per writer section + summary-and-predictions + assemble. */
export function reportProgress(template: ReportTemplate, phase: ReportPhase, done: number): { phase: ReportPhase; done: number; total: number } {
  const total = writerSectionIds(template).length + 3;
  return { phase, done: Math.min(done, total), total };
}
