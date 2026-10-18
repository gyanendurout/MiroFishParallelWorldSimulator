import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { ErrorInfo, WorldVars } from "@/lib/engine/schemas/common";
import type { CostEstimate } from "@/lib/engine/schemas/cost";
import type { GroupAggregate, RoundMetrics } from "@/lib/engine/schemas/metrics";
import type { RiskAssessment } from "@/lib/engine/schemas/narrative";
import type { RunProgress } from "@/lib/engine/schemas/progress";
import type { RunConfig, Variant } from "@/lib/engine/schemas/run";

import { agents } from "./agents";
import {
  costCheck,
  createdAt,
  id,
  textList,
  timestampMs,
  updatedAt,
  usd,
  uuidList,
} from "./columns";
import {
  eventAuthorKind,
  llmCallStatus,
  narrativeKind,
  narrativeMomentum,
  narrativeStance,
  partialReason,
  platform,
  roundStatus,
  runStatus,
} from "./enums";
import { scenarios } from "./scenarios";
import { worlds } from "./worlds";

/** DATA_MODEL.md section 4.10: one variant executed as R replicas. */
export const runGroups = pgTable(
  "run_groups",
  {
    id: id(),
    scenarioId: uuid()
      .notNull()
      .references(() => scenarios.id, { onDelete: "cascade" }),
    worldId: uuid()
      .notNull()
      .references(() => worlds.id, { onDelete: "cascade" }),
    label: text().notNull(),
    variant: jsonb().$type<Variant>().notNull(),
    config: jsonb().$type<RunConfig>().notNull(),
    baseSeed: integer().notNull(),
    replicas: smallint().notNull(),
    status: runStatus().notNull().default("queued"),
    partialReason: partialReason(),
    autoReport: boolean().notNull().default(true),
    aggregate: jsonb().$type<GroupAggregate>(),
    estimate: jsonb().$type<CostEstimate>().notNull(),
    costUsd: usd(),
    clonedFromId: uuid().references((): AnyPgColumn => runGroups.id, { onDelete: "set null" }),
    error: jsonb().$type<ErrorInfo>(),
    requestId: uuid(),
    startedAt: timestampMs(),
    completedAt: timestampMs(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("run_groups_scenario_idx").on(t.scenarioId, t.createdAt.desc().nullsFirst()),
    index("run_groups_world_idx").on(t.worldId),
    uniqueIndex("run_groups_request_uq")
      .on(t.requestId)
      .where(sql`${t.requestId} is not null`),
    costCheck("run_groups", t.costUsd),
  ],
).enableRLS();

/**
 * DATA_MODEL.md section 4.11: one replica. `dispatch_count` (Phase 1 plan decision) numbers the
 * dispatches so `run/replica.requested` gets the deterministic id `run-replica:<runId>:<count>`.
 */
export const runs = pgTable(
  "runs",
  {
    id: id(),
    runGroupId: uuid()
      .notNull()
      .references(() => runGroups.id, { onDelete: "cascade" }),
    worldId: uuid()
      .notNull()
      .references(() => worlds.id, { onDelete: "cascade" }),
    scenarioId: uuid()
      .notNull()
      .references(() => scenarios.id, { onDelete: "cascade" }),
    replicaIndex: smallint().notNull(),
    seed: integer().notNull(),
    status: runStatus().notNull().default("queued"),
    partialReason: partialReason(),
    config: jsonb().$type<RunConfig>().notNull(),
    worldVars: jsonb()
      .$type<WorldVars>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    currentRound: smallint().notNull().default(0),
    totalRounds: smallint().notNull(),
    cancelRequested: boolean().notNull().default(false),
    dispatchedAt: timestampMs(),
    dispatchCount: smallint().notNull().default(0),
    progress: jsonb().$type<RunProgress>().notNull(),
    costUsd: usd(),
    llmCallCount: integer().notNull().default(0),
    digest: text(),
    error: jsonb().$type<ErrorInfo>(),
    startedAt: timestampMs(),
    completedAt: timestampMs(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("runs_group_replica_uq").on(t.runGroupId, t.replicaIndex),
    index("runs_active_idx")
      .on(t.status, t.dispatchedAt)
      .where(sql`${t.status} in ('queued', 'running')`),
    index("runs_world_idx").on(t.worldId),
    index("runs_scenario_idx").on(t.scenarioId),
    costCheck("runs", t.costUsd),
  ],
).enableRLS();

/** DATA_MODEL.md section 4.12: scheduled interventions shared by all replicas of a group. */
export const runEvents = pgTable(
  "run_events",
  {
    id: id(),
    runGroupId: uuid()
      .notNull()
      .references(() => runGroups.id, { onDelete: "cascade" }),
    ordinal: smallint().notNull(),
    simMinute: integer().notNull(),
    round: smallint().notNull(),
    authorKind: eventAuthorKind().notNull(),
    authorAgentId: uuid().references(() => agents.id, { onDelete: "set null" }),
    authorLabel: text().notNull(),
    platform: platform().notNull(),
    communitySlug: text(),
    title: text().notNull(),
    content: text().notNull(),
    aboutSubject: boolean().notNull().default(true),
    sentiment: doublePrecision().notNull(),
    variables: jsonb()
      .$type<WorldVars>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    reachBoost: doublePrecision().notNull().default(1.5),
    targetSegments: textList(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("run_events_uq").on(t.runGroupId, t.ordinal),
    index("run_events_round_idx").on(t.runGroupId, t.round),
  ],
).enableRLS();

const runRef = () =>
  uuid()
    .notNull()
    .references(() => runs.id, { onDelete: "cascade" });

/** DATA_MODEL.md section 4.16: numeric state per agent per round (round 0 = baseline). */
export const agentStates = pgTable(
  "agent_states",
  {
    runId: runRef(),
    agentId: uuid()
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    round: smallint().notNull(),
    awareness: doublePrecision().notNull(),
    sentiment: doublePrecision().notNull(),
    intent: doublePrecision().notNull(),
    confidence: doublePrecision().notNull(),
    stanceText: text().notNull(),
    aware: boolean().notNull(),
    evidence: smallint(),
    llmAwareness: doublePrecision(),
    llmSentiment: doublePrecision(),
    llmIntent: doublePrecision(),
    fjSentiment: doublePrecision(),
    fjIntent: doublePrecision(),
    shadowAwareness: doublePrecision().notNull(),
    shadowSentiment: doublePrecision().notNull(),
    shadowIntent: doublePrecision().notNull(),
    active: boolean().notNull().default(false),
    exposed: boolean().notNull().default(false),
    lastActiveRound: smallint(),
    activeTurns: smallint().notNull().default(0),
    turnStatus: llmCallStatus(),
    innerThought: text(),
    memoryNote: text(),
    memorySummary: text(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "agent_states_pk", columns: [t.runId, t.agentId, t.round] }),
    index("agent_states_round_idx").on(t.runId, t.round),
    index("agent_states_agent_idx").on(t.agentId),
  ],
).enableRLS();

/** DATA_MODEL.md section 4.17: per-round bookkeeping and metrics. */
export const runRounds = pgTable(
  "run_rounds",
  {
    runId: runRef(),
    round: smallint().notNull(),
    simStartMinute: integer().notNull(),
    hours: doublePrecision().notNull(),
    status: roundStatus().notNull().default("pending"),
    activeCount: smallint().notNull().default(0),
    plannedBatches: smallint().notNull().default(0),
    completedBatches: smallint().notNull().default(0),
    llmCalls: integer().notNull().default(0),
    costUsd: usd(),
    metrics: jsonb().$type<RoundMetrics>(),
    startedAt: timestampMs(),
    settledAt: timestampMs(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "run_rounds_pk", columns: [t.runId, t.round] }),
    costCheck("run_rounds", t.costUsd),
  ],
).enableRLS();

/** DATA_MODEL.md section 4.18: narratives and emerging risks. */
export const narratives = pgTable(
  "narratives",
  {
    id: id(),
    runId: runRef(),
    round: smallint().notNull(),
    kind: narrativeKind().notNull(),
    ordinal: smallint().notNull(),
    title: text().notNull(),
    summary: text().notNull(),
    stance: narrativeStance().notNull(),
    segmentsDriving: textList(),
    representativePostIds: uuidList(),
    momentum: narrativeMomentum().notNull(),
    shareOfPosts: doublePrecision().notNull(),
    risk: jsonb().$type<RiskAssessment>(),
    model: text().notNull(),
    promptVersion: text().notNull(),
    seed: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("narratives_uq").on(t.runId, t.round, t.kind, t.ordinal),
    index("narratives_run_round_idx").on(t.runId, t.round),
  ],
).enableRLS();
