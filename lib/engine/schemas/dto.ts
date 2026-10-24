/**
 * Wire DTOs (API.md §3) and record → DTO projections: camelCase, ISO times, money as numbers, JSONB
 * as stored (DM §5). Shared contract (PD-2): change it only together with API.md. Client code
 * imports types only.
 */
import type {
  InterviewRecord,
  ReportRecord,
  RunGroupRecord,
  ScenarioRecord,
  SeedRecord,
  WorldRecord,
} from "@/lib/db/repositories";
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
