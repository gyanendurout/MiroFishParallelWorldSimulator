import "server-only";

import {
  getRepositories,
  requireRow,
  type RunGroupRecord,
  type RunRecord,
} from "@/lib/db/repositories";
import { computeGroupAggregate, createEngineContext, expandSchedule } from "@/lib/engine";
import type { GroupAggregate } from "@/lib/engine/schemas";
import {
  segmentRefs,
  toReportSummaryDto,
  toRunEventDto,
  toRunGroupDto,
  toRunSummaryDto,
  type ReportSummaryDto,
  type RunEventDto,
  type RunGroupDto,
  type RunSummaryDto,
  type SegmentRefDto,
} from "@/lib/engine/schemas/dto";
import { latestDate, weakEtag } from "@/lib/utils/etag";

export type RunGroupSnapshot = {
  readonly group: RunGroupRecord;
  readonly runs: readonly RunRecord[];
};
export type RoundWindowDto = {
  readonly round: number;
  readonly startMinute: number;
  readonly hours: number;
};
export type RunGroupStatusDto = {
  readonly runGroup: RunGroupDto;
  readonly runs: readonly RunSummaryDto[];
  readonly events: readonly RunEventDto[];
  readonly aggregate: GroupAggregate | null;
  readonly reports: readonly ReportSummaryDto[];
  /** The schedule expanded into round windows (the run page's timeline). */
  readonly rounds: readonly RoundWindowDto[];
  /** World segments with colour slots, so colours match across pages. */
  readonly segments: readonly SegmentRefDto[];
};

export async function loadRunGroupSnapshot(runGroupId: string): Promise<RunGroupSnapshot> {
  const repos = await getRepositories();
  const group = await requireRow(repos.runGroups.findById(runGroupId), "Run group");
  return { group, runs: await repos.runs.listByGroup(runGroupId) };
}

/** Cheap tag computed before the aggregate, so unchanged polls end at 304 (API.md section 1.4; replaces the 2 s cache, PD-17). */
export function runGroupEtag({ group, runs }: RunGroupSnapshot): string {
  return weakEtag({
    updatedAt: latestDate([group.updatedAt, ...runs.map((run) => run.updatedAt)]),
    version: runs.reduce((sum, run) => sum + run.progress.version, 0),
  });
}

async function aggregateOf(group: RunGroupRecord): Promise<GroupAggregate | null> {
  if (group.status === "queued") return null;
  return group.status === "running"
    ? computeGroupAggregate(await createEngineContext(), group.id)
    : group.aggregate;
}

/** R16 - also the loader of /runs/[groupId] (T4.4). */
export async function expandRunGroup(snapshot: RunGroupSnapshot): Promise<RunGroupStatusDto> {
  const repos = await getRepositories();
  const { group } = snapshot;
  const [events, reports, aggregate, world] = await Promise.all([
    repos.runEvents.listByGroup(group.id),
    repos.reports.listByRunGroup(group.id),
    aggregateOf(group),
    repos.worlds.findById(group.worldId),
  ]);
  return {
    runGroup: toRunGroupDto(group),
    runs: snapshot.runs.map(toRunSummaryDto),
    events: events.map(toRunEventDto),
    aggregate,
    reports: reports.map(toReportSummaryDto),
    rounds: expandSchedule(group.config.schedule).map((window) => ({
      round: window.round,
      startMinute: window.startMinute,
      hours: window.hours,
    })),
    segments: segmentRefs(world?.spec?.segments ?? []),
  };
}
