import "server-only";

import { getEnv } from "@/lib/config/env";
import { API_LIMITS } from "@/lib/config/limits";
import {
  createOnce,
  getRepositories,
  requireRow,
  type NewReportRecord,
  type ReportRecord,
  type Repositories,
  type RunGroupRecord,
} from "@/lib/db/repositories";
import { insertQueuedReport, newReportRow } from "@/lib/engine";
import { toReportSummaryDto, type ReportSummaryDto } from "@/lib/engine/schemas/dto";
import { enqueueFailure, enqueueOrFail } from "@/lib/jobs/enqueue";
import { eventIds } from "@/lib/jobs/events";
import { InvalidStateError, ValidationError, assertWithinLimit } from "@/lib/utils/errors";

import type { CreateReportBody, RetryReportBody } from "./schemas";

const FINISHED: ReadonlySet<string> = new Set(["completed", "completed_partial"]);

async function loadGroups(
  repos: Repositories,
  ids: readonly string[],
): Promise<readonly RunGroupRecord[]> {
  assertWithinLimit(
    "MAX_REPORT_GROUPS",
    ids.length,
    API_LIMITS.MAX_REPORT_GROUPS,
    "run groups per report",
  );
  if (new Set(ids).size !== ids.length) {
    throw new ValidationError("Each run group can appear once.", { reason: "duplicate_run_group" });
  }
  const groups = await Promise.all(
    ids.map((id) => requireRow(repos.runGroups.findById(id), "Run group")),
  );
  if (groups.some((group) => group.scenarioId !== groups[0]?.scenarioId)) {
    throw new ValidationError("All run groups must belong to one scenario.", {
      reason: "mixed_scenarios",
    });
  }
  const unfinished = groups.find((group) => !FINISHED.has(group.status));
  if (unfinished) {
    throw new InvalidStateError(
      "Wait until every run group has finished.",
      "group_not_finished",
      unfinished.status,
    );
  }
  await assertUsableReplica(repos, groups);
  return groups;
}

/** R22: a `completed_partial` group needs at least one completed replica to report on. */
async function assertUsableReplica(
  repos: Repositories,
  groups: readonly RunGroupRecord[],
): Promise<void> {
  for (const group of groups) {
    if (group.status !== "completed_partial") continue;
    const runs = await repos.runs.listByGroup(group.id);
    if (!runs.some((run) => run.status === "completed")) {
      throw new InvalidStateError(
        "The run group has no completed replica to report on.",
        "no_usable_replica",
        group.status,
      );
    }
  }
}

/** API.md R22 guards; the estimate cap applies ARCHITECTURE section 10.7 (PD-27). */
async function planReport(repos: Repositories, input: CreateReportBody): Promise<NewReportRecord> {
  const groups = await loadGroups(repos, input.runGroupIds);
  const baseline = groups[0];
  if (!baseline) {
    throw new ValidationError("Choose at least one run group.", { reason: "no_run_group" });
  }
  const scenario = await requireRow(repos.scenarios.findById(baseline.scenarioId), "Scenario");
  const template = input.template ?? scenario.settings.defaultReportTemplate;
  if (template === "calibration_review") {
    throw new ValidationError("This report template is not available yet.", {
      reason: "template_not_available",
    });
  }
  if (
    template === "price_sensitivity" &&
    !(await repos.interviews.hasCompletedPricePanel(baseline.id))
  ) {
    throw new InvalidStateError(
      "Run a price-sensitivity panel (PSM or Gabor-Granger) on the baseline first.",
      "panel_required",
    );
  }
  const env = getEnv();
  assertWithinLimit(
    "MAX_REPLICA_COST_USD",
    baseline.estimate.usd.report,
    env.MAX_REPLICA_COST_USD,
    "USD per report",
  );
  return {
    ...newReportRow({
      scenario,
      group: baseline,
      template,
      isMock: env.AI_PROVIDER === "mock",
      compareRunGroupIds: groups.slice(1).map((group) => group.id),
      title: input.title,
    }),
    requestId: input.requestId ?? null,
  };
}

async function markReportFailed(repos: Repositories, report: ReportRecord): Promise<void> {
  await repos.transaction(async (tx) => {
    await tx.reports.update(report.id, {
      status: "failed",
      error: enqueueFailure("The report could not be started."),
    });
    await tx.jobEvents.appendStatus({
      scenarioId: report.scenarioId,
      refType: "report",
      refId: report.id,
      from: report.status,
      to: "failed",
      reason: "job_enqueue_failed",
    });
  });
}

/** R22 - createReport; event report:<id>:1. */
export async function createReport(
  input: CreateReportBody,
): Promise<{ readonly report: ReportSummaryDto; readonly replayed?: true }> {
  const repos = await getRepositories();
  const { row, replayed } = await createOnce(
    input.requestId,
    (id) => repos.reports.findByRequestId(id),
    async () => {
      const values = await planReport(repos, input);
      return repos.transaction((tx) => insertQueuedReport(tx, values));
    },
  );
  if (replayed) return { report: toReportSummaryDto(row), replayed: true };
  await enqueueOrFail(
    { name: "report/generate.requested", id: eventIds.report(row.id, 1), data: { reportId: row.id } },
    () => markReportFailed(repos, row),
  );
  return { report: toReportSummaryDto(row) };
}

function retryTargets(
  report: ReportRecord,
  sectionIds: readonly string[] | undefined,
): readonly string[] | undefined {
  if (report.status === "failed") return undefined; // whole report, regenerated from the evidence pack (FR-RPT-13)
  const unknown = sectionIds?.find((id) => !report.sections.some((section) => section.id === id));
  if (unknown) {
    throw new ValidationError(`Unknown section "${unknown}".`, { reason: "unknown_section" });
  }
  const targets = sectionIds ?? report.sections.filter((s) => s.status === "failed").map((s) => s.id);
  if (targets.length === 0) {
    throw new InvalidStateError("Nothing to retry: no section failed.", "nothing_to_retry", report.status);
  }
  return targets;
}

/**
 * R25 - partial -> generating (listed or failed sections reset, finished ones kept), failed -> queued; the event is
 * report:<id>:<attempt>, counted from the earlier retries (PD-16).
 */
export async function retryReport(
  reportId: string,
  body: RetryReportBody,
): Promise<{ readonly report: ReportSummaryDto }> {
  const repos = await getRepositories();
  const { report, attempt, targets } = await repos.transaction(async (tx) => {
    const current = await requireRow(tx.reports.lockForUpdate(reportId), "Report");
    if (current.status !== "partial" && current.status !== "failed") {
      throw new InvalidStateError(
        "Only failed or partial reports can be retried.",
        current.status === "generating" ? "generating" : "not_retryable",
        current.status,
      );
    }
    const sectionIds = retryTargets(current, body.sectionIds);
    const next = current.status === "partial" ? "generating" : "queued";
    for (const section of current.sections) {
      if (sectionIds?.includes(section.id)) {
        await tx.reports.upsertSection(reportId, { ...section, status: "pending" });
      }
    }
    const updated = await tx.reports.update(reportId, { status: next, error: null, markdown: null });
    await tx.jobEvents.appendStatus({
      scenarioId: current.scenarioId,
      refType: "report",
      refId: reportId,
      from: current.status,
      to: next,
      reason: "retry",
    });
    const previous = await tx.jobEvents.countStatus({
      refType: "report",
      refId: reportId,
      reason: "retry",
    });
    return { report: updated, attempt: previous + 1, targets: sectionIds };
  });
  await enqueueOrFail(
    {
      name: "report/generate.requested",
      id: eventIds.report(reportId, attempt),
      data: targets ? { reportId, sectionIds: [...targets] } : { reportId },
    },
    () => markReportFailed(repos, report),
  );
  return { report: toReportSummaryDto(report) };
}
