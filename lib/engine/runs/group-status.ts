// lib/engine/runs/group-status.ts
import type { Repositories, RunGroupRecord } from "@/lib/db/repositories";
import type { GroupAggregate, ReportStatus, RunStatus } from "@/lib/engine/schemas";

import { isMockMode, type EngineContext } from "../context";
import { must } from "../guards";
import { aggregateGroup } from "../metrics/aggregate";
import { insertQueuedReport, newReportRow } from "../report/template";

export const TERMINAL_STATUSES: ReadonlySet<RunStatus> = new Set(["completed", "completed_partial", "failed", "cancelled"]);
export const USABLE_STATUSES: ReadonlySet<RunStatus> = new Set(["completed", "completed_partial"]);

/** D35: live (group not terminal) = usable plus running replicas' settled rounds; final = usable replicas only (FR-REP-06). */
async function groupAggregate(repos: Repositories, groupId: string, at: Date, mode: "live" | "final"): Promise<GroupAggregate | null> {
  const runs = (await repos.runs.listByGroup(groupId)).filter((r) => USABLE_STATUSES.has(r.status) || (mode === "live" && r.status === "running"));
  const replicas = await Promise.all(runs.map(async (r) => ({
    runId: r.id, rounds: (await repos.runRounds.listRange(r.id)).flatMap((x) => (x.status === "settled" && x.metrics !== null ? [x.metrics] : [])),
  })));
  const used = replicas.filter((r) => r.rounds.length > 0);
  return used.length === 0 ? null : aggregateGroup(used, at.toISOString());
}

/** Facade: the group's GroupAggregate as of now (null before any settled round). */
export async function computeGroupAggregate(ctx: EngineContext, runGroupId: string): Promise<GroupAggregate | null> {
  const group = must(await ctx.repos.runGroups.findById(runGroupId), "Run group");
  return groupAggregate(ctx.repos, group.id, ctx.clock.now(), TERMINAL_STATUSES.has(group.status) ? "final" : "live");
}

export type GroupTransition = { readonly status: RunStatus; readonly changed: boolean; readonly reportId: string | null };

/** A report in one of these statuses blocks a second auto-report for the same group (G7 ruling: cancel → resume → complete). */
const BLOCKING_REPORT_STATUSES: ReadonlySet<ReportStatus> = new Set(["queued", "generating", "ready"]);

async function insertAutoReport(tx: Repositories, group: RunGroupRecord, isMock: boolean): Promise<string | null> {
  const existing = await tx.reports.listByScenario(group.scenarioId);
  if (existing.some((r) => r.runGroupId === group.id && BLOCKING_REPORT_STATUSES.has(r.status))) return null;
  const scenario = must(await tx.scenarios.findById(group.scenarioId), "Scenario");
  const report = await insertQueuedReport(tx, newReportRow({ scenario, group, template: scenario.settings.defaultReportTemplate, isMock }));
  return report.id;
}

/** Inside the caller's transaction: Phase 1's recomputeStatus, then startedAt, the final aggregate and the auto-report (D52); a resumed group is no longer completed. */
export async function recomputeGroupStatusTx(tx: Repositories, input: { readonly runGroupId: string; readonly now: Date; readonly isMock: boolean }): Promise<GroupTransition> {
  const { group, previous, changed } = await tx.runGroups.recomputeStatus(input.runGroupId);
  if (!changed) return { status: group.status, changed, reportId: null };
  const terminal = TERMINAL_STATUSES.has(group.status);
  const started = previous.status === "queued" && group.status !== "cancelled" && group.startedAt === null;
  const reopened = !terminal && TERMINAL_STATUSES.has(previous.status);
  if (terminal || started || reopened) {
    await tx.runGroups.update(group.id, {
      ...(started ? { startedAt: input.now } : {}),
      ...(terminal ? { aggregate: await groupAggregate(tx, group.id, input.now, "final"), completedAt: input.now } : {}),
      ...(reopened ? { completedAt: null } : {}),
    });
  }
  const firstUsable = USABLE_STATUSES.has(group.status) && !USABLE_STATUSES.has(previous.status);
  const reportId = group.autoReport && firstUsable ? await insertAutoReport(tx, group, input.isMock) : null;
  return { status: group.status, changed, reportId };
}

/** One transaction (init, finalize, onFailure); cancel and resume call the Tx form inside their own. */
export async function recomputeGroupStatus(ctx: EngineContext, runGroupId: string): Promise<GroupTransition> {
  return ctx.repos.transaction((tx) => recomputeGroupStatusTx(tx, { runGroupId, now: ctx.clock.now(), isMock: isMockMode(ctx) }));
}
