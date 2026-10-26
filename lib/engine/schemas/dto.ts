/**
 * Wire DTOs (API.md §3) and record → DTO projections: camelCase, ISO times, money as numbers, JSONB
 * as stored (DM §5). Shared contract (PD-2): change it only together with API.md. Client code
 * imports types only.
 */
import type {
  AgentRecord,
  CommunityRecord,
  InterviewRecord,
  JobEventRecord,
  NarrativeRecord,
  PostView,
  ReportRecord,
  RoundRecord,
  RunEventRecord,
  RunGroupRecord,
  RunRecord,
  ScenarioRecord,
  SeedRecord,
  WorldRecord,
} from "@/lib/db/repositories";
import { formatSimLabel } from "@/lib/utils/format";
import { toIso, toIsoOrNull } from "@/lib/utils/iso";

export type ScenarioCounts = Readonly<
  Record<"seeds" | "worlds" | "runGroups" | "reports" | "interviews", number>
>;
export type LastRunGroup = {
  readonly id: string;
  readonly label: string;
  readonly status: RunGroupRecord["status"];
  readonly completedAt: Date | null;
};
/** Per-scenario dashboard figures (API.md R2, addendum G9), computed in one query per page. */
export type ScenarioListStats = {
  readonly costUsd: number;
  readonly runGroupCount: number;
  readonly lastRunAt: Date | null;
  readonly worldStatus: WorldRecord["status"] | null;
  readonly lastRunGroup: LastRunGroup | null;
};

export type ScenarioDto = Readonly<{
  id: string;
  title: string;
  question: string;
  description: string | null;
  template: ScenarioRecord["template"];
  status: ScenarioRecord["status"];
  subjectHint: string | null;
  seed: number;
  settings: ScenarioRecord["settings"];
  knowledgeStale: boolean;
  knowledgeStats: ScenarioRecord["knowledgeStats"];
  progress: ScenarioRecord["progress"];
  exampleKey: string | null;
  error: ScenarioRecord["error"];
  counts: ScenarioCounts;
  costUsd: number;
  createdAt: string;
  updatedAt: string;
}>;
export type ScenarioSummaryDto = Readonly<{
  id: string;
  title: string;
  question: string;
  template: ScenarioRecord["template"];
  status: ScenarioRecord["status"];
  costUsd: number;
  /** Same ledger sum as `costUsd` (addendum G9 name used by the dashboard). */
  totalCostUsd: number;
  runGroupCount: number;
  /** Latest run-group activity: completed, else started, else created. */
  lastRunAt: string | null;
  /** Status of the newest world, null before the first world. */
  worldStatus: WorldRecord["status"] | null;
  updatedAt: string;
  exampleKey: string | null;
  lastRunGroup: Readonly<{
    id: string;
    label: string;
    status: RunGroupRecord["status"];
    completedAt: string | null;
  }> | null;
}>;
export type SeedDto = Readonly<{
  id: string;
  kind: SeedRecord["kind"];
  title: string;
  filename: string | null;
  sourceUrl: string | null;
  finalUrl: string | null;
  fetchedAt: string | null;
  byteSize: number | null;
  charCount: number;
  wordCount: number;
  parseWarnings: readonly string[];
  extractedAt: string | null;
  createdAt: string;
  preview: string;
}>;
export type WorldSummaryDto = Readonly<{
  id: string;
  name: string;
  version: number;
  status: WorldRecord["status"];
  seed: number;
  targetSize: number;
  specSource: WorldRecord["specSource"];
  parentWorldId: string | null;
  progress: WorldRecord["progress"];
  costUsd: number;
  error: WorldRecord["error"];
  builtAt: string | null;
  createdAt: string;
}>;
export type RunGroupSummaryDto = Readonly<{
  id: string;
  worldId: string;
  label: string;
  status: RunGroupRecord["status"];
  partialReason: RunGroupRecord["partialReason"];
  replicas: number;
  baseSeed: number;
  costUsd: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}>;
export type ReportSummaryDto = Readonly<{
  id: string;
  template: ReportRecord["template"];
  status: ReportRecord["status"];
  title: string;
  runGroupIds: readonly string[];
  createdAt: string;
}>;
export type InterviewSummaryDto = Readonly<{
  id: string;
  kind: InterviewRecord["kind"];
  status: InterviewRecord["status"];
  title: string;
  runGroupId: string;
  runId: string;
  agentId: string | null;
  createdAt: string;
}>;

const SEED_PREVIEW_CHARS = 500;

export function toScenarioDto(
  row: ScenarioRecord,
  extras: { readonly counts: ScenarioCounts; readonly costUsd: number },
): ScenarioDto {
  return {
    id: row.id,
    title: row.title,
    question: row.question,
    description: row.description,
    template: row.template,
    status: row.status,
    subjectHint: row.subjectHint,
    seed: row.seed,
    settings: row.settings,
    knowledgeStale: row.knowledgeStale,
    knowledgeStats: row.knowledgeStats,
    progress: row.progress,
    exampleKey: row.exampleKey,
    error: row.error,
    counts: extras.counts,
    costUsd: extras.costUsd,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

export function toScenarioSummaryDto(
  row: ScenarioRecord,
  stats: ScenarioListStats,
): ScenarioSummaryDto {
  const last = stats.lastRunGroup;
  return {
    id: row.id,
    title: row.title,
    question: row.question,
    template: row.template,
    status: row.status,
    costUsd: stats.costUsd,
    totalCostUsd: stats.costUsd,
    runGroupCount: stats.runGroupCount,
    lastRunAt: toIsoOrNull(stats.lastRunAt),
    worldStatus: stats.worldStatus,
    updatedAt: toIso(row.updatedAt),
    exampleKey: row.exampleKey,
    lastRunGroup: last
      ? {
          id: last.id,
          label: last.label,
          status: last.status,
          completedAt: toIsoOrNull(last.completedAt),
        }
      : null,
  };
}

export function toSeedDto(row: SeedRecord): SeedDto {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    filename: row.filename,
    sourceUrl: row.sourceUrl,
    finalUrl: row.finalUrl,
    fetchedAt: toIsoOrNull(row.fetchedAt),
    byteSize: row.byteSize,
    charCount: row.charCount,
    wordCount: row.wordCount,
    parseWarnings: row.parseWarnings,
    extractedAt: toIsoOrNull(row.extractedAt),
    createdAt: toIso(row.createdAt),
    preview: row.contentText.slice(0, SEED_PREVIEW_CHARS),
  };
}

export function toWorldSummaryDto(row: WorldRecord): WorldSummaryDto {
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    status: row.status,
    seed: row.seed,
    targetSize: row.targetSize,
    specSource: row.specSource,
    parentWorldId: row.parentWorldId,
    progress: row.progress,
    costUsd: row.costUsd,
    error: row.error,
    builtAt: toIsoOrNull(row.builtAt),
    createdAt: toIso(row.createdAt),
  };
}

export function toRunGroupSummaryDto(row: RunGroupRecord): RunGroupSummaryDto {
  return {
    id: row.id,
    worldId: row.worldId,
    label: row.label,
    status: row.status,
    partialReason: row.partialReason,
    replicas: row.replicas,
    baseSeed: row.baseSeed,
    costUsd: row.costUsd,
    createdAt: toIso(row.createdAt),
    startedAt: toIsoOrNull(row.startedAt),
    completedAt: toIsoOrNull(row.completedAt),
  };
}

export function toReportSummaryDto(row: ReportRecord): ReportSummaryDto {
  return {
    id: row.id,
    template: row.template,
    status: row.status,
    title: row.title,
    runGroupIds: [row.runGroupId, ...row.compareRunGroupIds],
    createdAt: toIso(row.createdAt),
  };
}

export function toInterviewSummaryDto(row: InterviewRecord): InterviewSummaryDto {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    title: row.title,
    runGroupId: row.runGroupId,
    runId: row.runId,
    agentId: row.agentId,
    createdAt: toIso(row.createdAt),
  };
}

/* ---- T3.3: worlds, run groups, runs, reports, interviews (API.md R10-R29) ---- */

export type WorldDto = WorldSummaryDto &
  Readonly<{
    scenarioId: string;
    spec: WorldRecord["spec"];
    stats: WorldRecord["stats"];
    modelIds: WorldRecord["modelIds"];
  }>;
export type AgentSummaryDto = Readonly<{
  id: string;
  index: number;
  name: string;
  handle: string;
  segmentId: string | null;
  actorRole: AgentRecord["actorRole"];
  activityTier: AgentRecord["activityTier"];
  influenceTier: AgentRecord["influenceTier"];
  attributes: AgentRecord["attributes"];
  persona: AgentRecord["persona"];
  baseline: AgentRecord["baseline"];
  promptTokens: number;
}>;
export type CommunityDto = Readonly<{
  slug: string;
  name: string;
  description: string;
  topicTags: readonly string[];
  memberCount: number;
}>;
/** A world segment with its colour slot 1-8, served with run-group and report payloads (addendum UI T4.4/T4.5). */
export type SegmentRefDto = Readonly<{ id: string; name: string; colorSlot: number }>;
export type RunGroupDto = RunGroupSummaryDto &
  Readonly<{
    scenarioId: string;
    variant: RunGroupRecord["variant"];
    config: RunGroupRecord["config"];
    autoReport: boolean;
    estimate: RunGroupRecord["estimate"];
    clonedFromId: string | null;
    error: RunGroupRecord["error"];
    updatedAt: string;
  }>;
export type RunSummaryDto = Readonly<{
  id: string;
  replicaIndex: number;
  seed: number;
  status: RunRecord["status"];
  partialReason: RunRecord["partialReason"];
  currentRound: number;
  totalRounds: number;
  progress: RunRecord["progress"];
  costUsd: number;
}>;
export type RunDto = RunSummaryDto &
  Readonly<{
    runGroupId: string;
    config: RunRecord["config"];
    worldVars: RunRecord["worldVars"];
    cancelRequested: boolean;
    llmCallCount: number;
    digest: string | null;
    error: RunRecord["error"];
    startedAt: string | null;
    completedAt: string | null;
  }>;
export type RunEventDto = Readonly<{
  id: string;
  ordinal: number;
  simMinute: number;
  simLabel: string;
  round: number;
  authorKind: RunEventRecord["authorKind"];
  authorAgentId: string | null;
  authorLabel: string;
  platform: RunEventRecord["platform"];
  communitySlug: string | null;
  title: string;
  content: string;
  aboutSubject: boolean;
  sentiment: number;
  variables: RunEventRecord["variables"];
  reachBoost: number;
  targetSegments: readonly string[];
}>;
export type RoundDto = Readonly<{
  round: number;
  simStartMinute: number;
  simLabel: string;
  hours: number;
  status: RoundRecord["status"];
  activeCount: number;
  llmCalls: number;
  costUsd: number;
  metrics: Readonly<Record<string, unknown>> | null;
}>;
export type NarrativeDto = Readonly<{
  id: string;
  round: number;
  kind: NarrativeRecord["kind"];
  ordinal: number;
  title: string;
  summary: string;
  stance: NarrativeRecord["stance"];
  segmentsDriving: readonly string[];
  representativePostIds: readonly string[];
  momentum: NarrativeRecord["momentum"];
  shareOfPosts: number;
  risk: NarrativeRecord["risk"];
}>;
export type ReportDto = Readonly<{
  id: string;
  scenarioId: string;
  runGroupIds: readonly string[];
  template: ReportRecord["template"];
  status: ReportRecord["status"];
  title: string;
  verdict: ReportRecord["verdict"];
  bottomLine: ReportRecord["bottomLine"];
  sections: ReportRecord["sections"];
  predictions: ReportRecord["predictions"];
  audit: ReportRecord["audit"];
  isMock: boolean;
  costUsd: number;
  error: ReportRecord["error"];
  createdAt: string;
  completedAt: string | null;
}>;
export type JobEventDto = Readonly<{
  seq: number;
  at: string;
  level: JobEventRecord["level"];
  code: string;
  message: string;
  stepId: string | null;
  data: JobEventRecord["data"];
}>;
export type ChatInterviewDto = Readonly<{
  kind: "chat";
  id: string;
  status: InterviewRecord["status"];
  title: string;
  runGroupId: string;
  runId: string;
  agent: AgentSummaryDto;
  transcript: InterviewRecord["transcript"];
  createdAt: string;
  updatedAt: string;
}>;
export type PanelInterviewDto = Readonly<{
  kind: "panel";
  id: string;
  status: InterviewRecord["status"];
  title: string;
  runGroupId: string;
  runId: string;
  panel: InterviewRecord["panel"];
  progress: Readonly<{ answered: number; total: number }>;
  results: InterviewRecord["results"];
  answers?: InterviewRecord["answers"];
  error: InterviewRecord["error"];
  createdAt: string;
  updatedAt: string;
}>;
export type InterviewDto = ChatInterviewDto | PanelInterviewDto;

export function toWorldDto(row: WorldRecord): WorldDto {
  return {
    ...toWorldSummaryDto(row),
    scenarioId: row.scenarioId,
    spec: row.spec,
    stats: row.stats,
    modelIds: row.modelIds,
  };
}

/** Never carries `systemPrompt`: it is served only through R11's `includePrompt` call. */
export function toAgentSummaryDto(row: AgentRecord): AgentSummaryDto {
  return {
    id: row.id,
    index: row.index,
    name: row.name,
    handle: row.handle,
    segmentId: row.segmentId,
    actorRole: row.actorRole,
    activityTier: row.activityTier,
    influenceTier: row.influenceTier,
    attributes: row.attributes,
    persona: row.persona,
    baseline: row.baseline,
    promptTokens: row.promptTokens,
  };
}

export function toCommunityDto(row: CommunityRecord): CommunityDto {
  return {
    slug: row.slug,
    name: row.name,
    description: row.description,
    topicTags: row.topicTags,
    memberCount: row.memberCount,
  };
}

export function toRunGroupDto(row: RunGroupRecord): RunGroupDto {
  return {
    ...toRunGroupSummaryDto(row),
    scenarioId: row.scenarioId,
    variant: row.variant,
    config: row.config,
    autoReport: row.autoReport,
    estimate: row.estimate,
    clonedFromId: row.clonedFromId,
    error: row.error,
    updatedAt: toIso(row.updatedAt),
  };
}

export function toRunSummaryDto(row: RunRecord): RunSummaryDto {
  return {
    id: row.id,
    replicaIndex: row.replicaIndex,
    seed: row.seed,
    status: row.status,
    partialReason: row.partialReason,
    currentRound: row.currentRound,
    totalRounds: row.totalRounds,
    progress: row.progress,
    costUsd: row.costUsd,
  };
}

export function toRunDto(row: RunRecord): RunDto {
  return {
    ...toRunSummaryDto(row),
    runGroupId: row.runGroupId,
    config: row.config,
    worldVars: row.worldVars,
    cancelRequested: row.cancelRequested,
    llmCallCount: row.llmCallCount,
    digest: row.digest,
    error: row.error,
    startedAt: toIsoOrNull(row.startedAt),
    completedAt: toIsoOrNull(row.completedAt),
  };
}

export function toRunEventDto(row: RunEventRecord): RunEventDto {
  return {
    id: row.id,
    ordinal: row.ordinal,
    simMinute: row.simMinute,
    simLabel: formatSimLabel(row.simMinute),
    round: row.round,
    authorKind: row.authorKind,
    authorAgentId: row.authorAgentId,
    authorLabel: row.authorLabel,
    platform: row.platform,
    communitySlug: row.communitySlug,
    title: row.title,
    content: row.content,
    aboutSubject: row.aboutSubject,
    sentiment: row.sentiment,
    variables: row.variables,
    reachBoost: row.reachBoost,
    targetSegments: row.targetSegments,
  };
}

/** `keepSegments = false` drops `metrics.bySegment` to shrink the payload (API.md R20). */
export function toRoundDto(row: RoundRecord, keepSegments: boolean): RoundDto {
  const metrics =
    row.metrics && !keepSegments
      ? Object.fromEntries(Object.entries(row.metrics).filter(([key]) => key !== "bySegment"))
      : row.metrics;
  return {
    round: row.round,
    simStartMinute: row.simStartMinute,
    simLabel: formatSimLabel(row.simStartMinute),
    hours: row.hours,
    status: row.status,
    activeCount: row.activeCount,
    llmCalls: row.llmCalls,
    costUsd: row.costUsd,
    metrics,
  };
}

export function toNarrativeDto(row: NarrativeRecord): NarrativeDto {
  return {
    id: row.id,
    round: row.round,
    kind: row.kind,
    ordinal: row.ordinal,
    title: row.title,
    summary: row.summary,
    stance: row.stance,
    segmentsDriving: row.segmentsDriving,
    representativePostIds: row.representativePostIds,
    momentum: row.momentum,
    shareOfPosts: row.shareOfPosts,
    risk: row.risk,
  };
}

/** The full evidence pack and the cached Markdown stay server-side (API.md R23). */
export function toReportDto(row: ReportRecord): ReportDto {
  return {
    id: row.id,
    scenarioId: row.scenarioId,
    runGroupIds: [row.runGroupId, ...row.compareRunGroupIds],
    template: row.template,
    status: row.status,
    title: row.title,
    verdict: row.verdict,
    bottomLine: row.bottomLine,
    sections: row.sections,
    predictions: row.predictions,
    audit: row.audit,
    isMock: row.isMock,
    costUsd: row.costUsd,
    error: row.error,
    createdAt: toIso(row.createdAt),
    completedAt: toIsoOrNull(row.completedAt),
  };
}

export function toJobEventDto(row: JobEventRecord): JobEventDto {
  return {
    seq: row.seq,
    at: toIso(row.createdAt),
    level: row.level,
    code: row.code,
    message: row.message,
    stepId: row.stepId,
    data: row.data,
  };
}

const COLOR_SLOTS = 8;

/**
 * Segment colour slots 1-8 by descending share (ties keep spec order), the rule of UI section 7.2, so
 * a segment has the same colour on every page (addendum "UI T4.4 + T4.5"). Beyond eight segments the
 * last slot is reused.
 */
export function segmentRefs(
  segments: readonly { readonly id: string; readonly name: string; readonly share: number }[],
): SegmentRefDto[] {
  const rank = new Map(
    segments
      .map((segment, index) => ({ segment, index }))
      .toSorted((a, b) => b.segment.share - a.segment.share || a.index - b.index)
      .map(({ segment }, position) => [segment.id, Math.min(position + 1, COLOR_SLOTS)] as const),
  );
  return segments.map((segment) => ({
    id: segment.id,
    name: segment.name,
    colorSlot: rank.get(segment.id) ?? COLOR_SLOTS,
  }));
}

export type PostAuthorDto =
  | Readonly<{
      agentId: string;
      name: string;
      handle: string;
      segmentId: string | null;
      actorRole: string | null;
      influenceTier: string;
    }>
  | Readonly<{ label: string }>;
export type PostDto = Readonly<{
  id: string;
  seq: number;
  round: number;
  simMinute: number;
  simLabel: string;
  platform: PostView["platform"];
  kind: PostView["kind"];
  communitySlug: string | null;
  /** Forum thread roots only (addendum G12). */
  title?: string | null;
  author: PostAuthorDto;
  parentPostId: string | null;
  rootPostId: string | null;
  quotedPostId: string | null;
  quoted: Readonly<{ id: string; seq: number; handle: string | null; excerpt: string }> | null;
  content: string;
  sentiment: number;
  topics: readonly string[];
  mentionsSubject: boolean;
  brandMentions: readonly string[];
  counts: Readonly<{
    likes: number;
    replies: number;
    reposts: number;
    quotes: number;
    exposures: number;
  }>;
  engagement: number;
  runEventId: string | null;
}>;

const EXCERPT_CHARS = 140;
const excerpt = (text: string): string =>
  text.length <= EXCERPT_CHARS ? text : `${text.slice(0, EXCERPT_CHARS - 1).trimEnd()}…`;

export function toPostDto(view: PostView): PostDto {
  const author: PostAuthorDto = view.author
    ? {
        agentId: view.author.id,
        name: view.author.name,
        handle: view.author.handle,
        segmentId: view.author.segmentId,
        actorRole: view.author.actorRole,
        influenceTier: view.author.influenceTier,
      }
    : { label: view.authorLabel ?? "Narrator" };
  return {
    id: view.id,
    seq: view.seq,
    round: view.round,
    simMinute: view.simMinute,
    simLabel: formatSimLabel(view.simMinute),
    platform: view.platform,
    kind: view.kind,
    communitySlug: view.communitySlug,
    ...(view.title === null ? {} : { title: view.title }),
    author,
    parentPostId: view.parentPostId,
    rootPostId: view.rootPostId,
    quotedPostId: view.quotedPostId,
    quoted: view.quoted
      ? {
          id: view.quoted.id,
          seq: view.quoted.seq,
          handle: view.quoted.handle,
          excerpt: excerpt(view.quoted.content),
        }
      : null,
    content: view.content,
    sentiment: view.sentiment,
    topics: view.topics,
    mentionsSubject: view.mentionsSubject,
    brandMentions: view.brandMentions,
    counts: {
      likes: view.likeCount,
      replies: view.replyCount,
      reposts: view.repostCount,
      quotes: view.quoteCount,
      exposures: view.exposureCount,
    },
    engagement: view.engagement,
    runEventId: view.runEventId,
  };
}
