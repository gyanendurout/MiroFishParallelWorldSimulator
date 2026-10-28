import "server-only";

import { getRepositories, requireRow, type ReportRecord, type Repositories } from "@/lib/db/repositories";
import {
  segmentRefs,
  toPostDto,
  toReportDto,
  type PostDto,
  type ReportDto,
  type SegmentRefDto,
} from "@/lib/engine/schemas/dto";
import { payloadVersion, weakEtag } from "@/lib/utils/etag";

import { buildChartSources, type ChartSourcesDto } from "./chart-sources";

/** A cited post with the replica it belongs to (addendum G2). */
export type CitedPostDto = PostDto & {
  readonly runId: string | null;
  readonly replicaIndex: number | null;
};
export type ReportViewDto = {
  readonly report: ReportDto;
  /** Every chart table a ChartSpec may reference (addendum G14). */
  readonly series: ChartSourcesDto;
  readonly citedPosts: readonly CitedPostDto[];
  /** Baseline world segments with colour slots, so colours match the run pages. */
  readonly segments: readonly SegmentRefDto[];
};

const EMPTY_SOURCES: ChartSourcesDto = { series: {}, lifts: [], hist: {}, sov: {}, psm: {}, gg: {} };

async function citedPostsOf(
  repos: Repositories,
  postIds: readonly string[],
): Promise<readonly CitedPostDto[]> {
  if (postIds.length === 0) return [];
  const views = await repos.posts.withAuthors(await repos.posts.findByIds(postIds));
  const runIds = [...new Set(views.flatMap((view) => (view.runId ? [view.runId] : [])))];
  const runs = await Promise.all(runIds.map((id) => repos.runs.findById(id)));
  const replicas = new Map(runs.flatMap((run) => (run ? [[run.id, run.replicaIndex] as const] : [])));
  return views.map((view) => ({
    ...toPostDto(view),
    runId: view.runId,
    replicaIndex: view.runId ? (replicas.get(view.runId) ?? null) : null,
  }));
}

/** Cheap tag from `updatedAt` and the section statuses, so no payload is hashed (chart tables and posts are large). */
function reportEtag(report: ReportRecord): string {
  const statuses = report.sections.map((section) => `${section.id}:${section.status}`).join("|");
  return weakEtag({
    updatedAt: report.updatedAt,
    version: payloadVersion({ status: report.status, statuses }),
  });
}

/** R23 - sections appear as they finish; all chart tables and cited posts are sent (API.md R23). Also the /reports/[id] loader (T4.5). */
export async function getReportView(
  reportId: string,
): Promise<{ readonly data: ReportViewDto; readonly etag: string }> {
  const repos = await getRepositories();
  const report = await requireRow(repos.reports.findById(reportId), "Report");
  const postIds = [
    ...new Set(report.sections.flatMap((section) => section.evidence.map((e) => e.postId))),
  ];
  const [citedPosts, group] = await Promise.all([
    citedPostsOf(repos, postIds),
    repos.runGroups.findById(report.runGroupId),
  ]);
  const world = group ? await repos.worlds.findById(group.worldId) : null;
  const data: ReportViewDto = {
    report: toReportDto(report),
    series: report.evidencePack ? buildChartSources(report.evidencePack) : EMPTY_SOURCES,
    citedPosts,
    segments: segmentRefs(world?.spec?.segments ?? []),
  };
  return { data, etag: reportEtag(report) };
}
