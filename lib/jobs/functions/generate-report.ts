// lib/jobs/functions/generate-report.ts
import {
  assembleStep,
  evidencePackStep,
  failReport,
  sectionPlan,
  sectionStep,
  stepNames,
  summaryStep,
  type EngineContext,
} from "@/lib/engine";
import { NotFoundError } from "@/lib/utils/errors";

import type { JobDefinition } from "../driver";
import { engineStep, engineSteps, type JobEngine } from "./steps";

/** D22: the drafts first, then the sections written last; a retry runs only the sections it names. */
async function sectionWaves(
  ctx: EngineContext,
  reportId: string,
  only: readonly string[] | undefined,
): Promise<string[][]> {
  const report = await ctx.repos.reports.findById(reportId);
  if (!report) throw new NotFoundError("Report");
  const plan = sectionPlan(report.template);
  const keep = (ids: readonly string[]): string[] =>
    ids.filter((id) => only === undefined || only.includes(id));
  return [keep(plan.first), keep(plan.second)].filter((wave) => wave.length > 0);
}

/**
 * API §6.2: evidence-pack (rebuilt for a fresh request, reused on a section retry) → section-* (parallel per wave) →
 * summary-and-predictions → assemble. A section's UpstreamAiError fails only that section (the step records it; report partial).
 */
export const generateReport: JobDefinition<"report/generate.requested", JobEngine> = {
  id: "generate-report",
  trigger: "report/generate.requested",
  retries: 3,
  concurrency: [{ limit: 2 }, { limit: 1, key: "event.data.reportId" }],
  subject: (data) => ({ kind: "report", id: data.reportId }),
  async handler({ event, step, progress, engine }) {
    const job = { step, progress, engine };
    const { reportId, sectionIds } = event.data;
    await engineStep(job, stepNames.evidencePack, (ctx) =>
      evidencePackStep(ctx, { reportId, rebuild: sectionIds === undefined }),
    );
    // The template never changes, so every Inngest re-entry computes the same waves outside a step.
    for (const wave of await sectionWaves(engine.ctx, reportId, sectionIds)) {
      await engineSteps(
        job,
        wave.map((sectionId) => ({
          name: stepNames.section(sectionId),
          fn: (ctx) => sectionStep(ctx, { reportId, sectionId }),
        })),
      );
    }
    await engineStep(job, stepNames.summary, (ctx) => summaryStep(ctx, { reportId }));
    const done = await engineStep(job, stepNames.assemble, (ctx) =>
      assembleStep(ctx, { reportId }),
    );
    return done.status === "partial"
      ? { status: "completed_partial", reason: "sections_failed" }
      : { status: "completed" };
  },
  onFailure: ({ event, error, engine }) =>
    failReport(engine.ctx, { reportId: event.data.reportId, error }),
};
