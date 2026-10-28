import "server-only";

import { z } from "zod";

import { API_LIMITS } from "@/lib/config/limits";
import {
  getRepositories,
  requireRow,
  type RunGroupRecord,
  type PostRecord,
  type ReportRecord,
  type Repositories,
  type RunRecord,
} from "@/lib/db/repositories";
import { computeGroupAggregate, createEngineContext, expandSchedule } from "@/lib/engine";
import type { GroupAggregate, RoundMetrics } from "@/lib/engine/schemas";
import {
  segmentRefs,
  toJobEventDto,
  toNarrativeDto,
  toPostDto,
  toReportSummaryDto,
  toRoundDto,
  toRunDto,
  toRunEventDto,
  toRunGroupDto,
  toRunSummaryDto,
  type JobEventDto,
  type NarrativeDto,
  type PostDto,
  type ReportSummaryDto,
  type RoundDto,
  type RunDto,
  type RunEventDto,
  type RunGroupDto,
  type RunSummaryDto,
  type SegmentRefDto,
} from "@/lib/engine/schemas/dto";
import { NotFoundError } from "@/lib/utils/errors";
import { latestDate, weakEtag } from "@/lib/utils/etag";
import { formatSimLabel } from "@/lib/utils/format";
import { decodeCursor, toPage, type Page } from "@/lib/utils/pagination";

import type { AgentStatesQuery, PostsQuery, RoundsQuery, RunGroupDraft, RunQuery } from "./schemas";

/** A thread holds at most this many posts (root plus replies) in one response. */
const THREAD_MAX = 500;
const MINUTES_PER_DAY = 1_440;
const MINUTES_PER_HOUR = 60;

export type RunGroupSnapshot = {
  readonly group: RunGroupRecord;
  readonly runs: readonly RunRecord[];
  readonly reports: readonly ReportRecord[];
  readonly lastEventSeq: number;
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
  const runs = await repos.runs.listByGroup(runGroupId);
  const [reports, lastEventSeq] = await Promise.all([
    repos.reports.listByRunGroup(runGroupId),
    repos.jobEvents.latestSeqByGroup(
      runGroupId,
      runs.map((run) => run.id),
    ),
  ]);
  return { group, runs, reports, lastEventSeq };
}

/** Cheap tag computed before the aggregate, so unchanged polls end at 304 (API.md section 1.4; replaces the 2 s cache, PD-17). */
export function runGroupEtag({ group, runs, reports, lastEventSeq }: RunGroupSnapshot): string {
  return weakEtag({
    updatedAt: latestDate([
      group.updatedAt,
      ...runs.map((run) => run.updatedAt),
      ...reports.map((report) => report.updatedAt),
    ]),
    version: runs.reduce((sum, run) => sum + run.progress.version, reports.length),
    lastSeq: lastEventSeq,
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
  const reports = snapshot.reports;
  const [events, aggregate, world] = await Promise.all([
    repos.runEvents.listByGroup(group.id),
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

const POST_CURSOR = z.tuple([z.int(), z.uuid()]);
const STATE_CURSOR = z.tuple([z.int().min(0), z.uuid()]);
export type RunViewDto = {
  readonly run: RunDto;
  readonly latestRound: {
    readonly round: number;
    readonly simLabel: string;
    readonly metrics: RoundMetrics;
  } | null;
  readonly logs: { readonly items: readonly JobEventDto[]; readonly lastSeq: number };
};
export type AgentStateDto = {
  readonly agentId: string;
  readonly segmentId: string | null;
  readonly awareness: number;
  readonly sentiment: number;
  readonly intent: number;
  readonly stanceText: string;
};

/** R19 - ETag W/"<updatedAt>-<progress.version>-<last log seq>" (API.md section 1.4). */
export async function getRunView(
  runId: string,
  query: RunQuery,
): Promise<{ readonly data: RunViewDto; readonly etag: string }> {
  const repos = await getRepositories();
  const run = await requireRow(repos.runs.findById(runId), "Run");
  const [latest, logs] = await Promise.all([
    repos.runRounds.latestSettled(runId),
    repos.jobEvents.listByRun(runId, { afterSeq: query.logsAfter, limit: query.logLimit }),
  ]);
  const lastSeq = logs.at(-1)?.seq ?? query.logsAfter;
  const latestRound = latest?.metrics
    ? {
        round: latest.round,
        simLabel: formatSimLabel(latest.simStartMinute),
        metrics: latest.metrics,
      }
    : null;
  return {
    data: { run: toRunDto(run), latestRound, logs: { items: logs.map(toJobEventDto), lastSeq } },
    etag: weakEtag({ updatedAt: run.updatedAt, version: run.progress.version, lastSeq }),
  };
}

/** R20 */
export async function getRunRounds(
  runId: string,
  query: RoundsQuery,
): Promise<{ readonly rounds: readonly RoundDto[]; readonly narratives: readonly NarrativeDto[] }> {
  const repos = await getRepositories();
  await requireRow(repos.runs.findById(runId), "Run");
  const [rounds, narratives] = await Promise.all([
    repos.runRounds.listRange(runId, { from: query.from, to: query.to }),
    repos.narratives.listByRun(runId),
  ]);
  return {
    rounds: rounds.map((round) => toRoundDto(round, query.segments === "1")),
    narratives: narratives.map(toNarrativeDto),
  };
}

async function threadPosts(repos: Repositories, run: RunRecord, rootId: string) {
  const [root] = await repos.posts.findByIds([rootId]);
  if (!root || root.runId !== run.id) throw new NotFoundError("Thread");
  return repos.posts.list({ runId: run.id, threadId: rootId, order: "asc", limit: THREAD_MAX });
}

/** R21 - browser (cursor), live (`afterSeq`) and thread (`threadId`) modes; live and thread answer `nextCursor: null`. */
export async function getRunPosts(runId: string, query: PostsQuery): Promise<Page<PostDto>> {
  const repos = await getRepositories();
  const run = await requireRow(repos.runs.findById(runId), "Run");
  const view = async (rows: readonly PostRecord[]) =>
    (await repos.posts.withAuthors(rows)).map(toPostDto);
  if (query.threadId) {
    return { items: await view(await threadPosts(repos, run, query.threadId)), nextCursor: null };
  }
  if (query.afterSeq !== undefined) {
    const rows = await repos.posts.list({
      runId,
      order: "asc",
      cursorSeq: query.afterSeq,
      limit: API_LIMITS.LIVE_POSTS_MAX,
    });
    return { items: await view(rows), nextCursor: null };
  }
  const after = query.cursor ? decodeCursor(query.cursor, POST_CURSOR) : undefined;
  const rows = await repos.posts.list({
    runId,
    round: query.round,
    platform: query.platform,
    segmentId: query.segment,
    community: query.community,
    order: query.order,
    cursorSeq: after?.[0],
    limit: query.limit + 1,
  });
  const page = toPage(
    rows,
    query.limit,
    (post) => [post.seq, post.id],
    (post) => post,
  );
  return { items: await view(page.items), nextCursor: page.nextCursor };
}

/** G11 - per-replica agent state at `round=final|<n>`, cursor paginated by agent index. */
export async function getAgentStates(
  runId: string,
  query: AgentStatesQuery,
): Promise<Page<AgentStateDto>> {
  const repos = await getRepositories();
  await requireRow(repos.runs.findById(runId), "Run");
  const round =
    query.round === "final"
      ? ((await repos.runRounds.latestSettled(runId))?.round ?? 0)
      : query.round;
  const after = query.cursor ? decodeCursor(query.cursor, STATE_CURSOR) : undefined;
  const rows = await repos.agentStates.pageByRound(runId, round, {
    afterIndex: after?.[0],
    limit: query.limit,
  });
  return toPage(
    rows,
    query.limit,
    (row) => [row.agentIndex, row.agentId],
    (row) => ({
      agentId: row.agentId,
      segmentId: row.segmentId,
      awareness: row.awareness,
      sentiment: row.sentiment,
      intent: row.intent,
      stanceText: row.stanceText,
    }),
  );
}

export type RunGroupDraftInput = z.input<typeof RunGroupDraft>;
const pad = (value: number): string => String(value).padStart(2, "0");
const dayAndTime = (minute: number): { readonly day: number; readonly time: string } => ({
  day: Math.floor(minute / MINUTES_PER_DAY) + 1,
  time: `${pad(Math.floor((minute % MINUTES_PER_DAY) / MINUTES_PER_HOUR))}:${pad(minute % MINUTES_PER_HOUR)}`,
});

/** draftVariantAction (FR-EVT-05): the group's config and events with an empty label; nothing is written. */
export async function getVariantDraft(
  runGroupId: string,
): Promise<{ readonly draft: RunGroupDraftInput }> {
  const repos = await getRepositories();
  const group = await requireRow(repos.runGroups.findById(runGroupId), "Run group");
  const events = await repos.runEvents.listByGroup(runGroupId);
  const { schedule, replicas, maxActivePerRound, models, maxCostUsd, maxGroupCostUsd } =
    group.config;
  return {
    draft: {
      worldId: group.worldId,
      variant: {
        label: "",
        description: group.variant.description,
        variables: group.variant.variables,
      },
      config: { schedule, replicas, maxActivePerRound, models, maxCostUsd, maxGroupCostUsd },
      events: events.map((event) => ({
        ...dayAndTime(event.simMinute),
        authorKind: event.authorKind,
        authorAgentId: event.authorAgentId ?? undefined,
        authorLabel: event.authorLabel,
        platform: event.platform,
        communitySlug: event.communitySlug ?? undefined,
        title: event.title,
        content: event.content,
        aboutSubject: event.aboutSubject,
        sentiment: event.sentiment,
        variables: event.variables,
        reachBoost: event.reachBoost,
        targetSegments: event.targetSegments,
      })),
      baseSeed: group.baseSeed,
      autoReport: group.autoReport,
      clonedFromId: group.id,
    },
  };
}
