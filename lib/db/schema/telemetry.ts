import { sql } from "drizzle-orm";
import { bigint, index, integer, jsonb, pgTable, smallint, text, uuid } from "drizzle-orm/pg-core";

import { costCheck, createdAt, id, usd } from "./columns";
import { jobLevel, jobRefType, llmCallStatus, llmPurpose, llmRole } from "./enums";
import { interviews } from "./interviews";
import { reports } from "./reports";
import { runs } from "./runs";
import { scenarios } from "./scenarios";
import { worlds } from "./worlds";

/** DATA_MODEL.md section 4.21: one row per model call attempt (the cost ledger). */
export const llmCalls = pgTable(
  "llm_calls",
  {
    id: id(),
    scenarioId: uuid()
      .notNull()
      .references(() => scenarios.id, { onDelete: "cascade" }),
    refType: jobRefType().notNull(),
    refId: uuid().notNull(),
    worldId: uuid().references(() => worlds.id, { onDelete: "cascade" }),
    runId: uuid().references(() => runs.id, { onDelete: "cascade" }),
    reportId: uuid().references(() => reports.id, { onDelete: "cascade" }),
    interviewId: uuid().references(() => interviews.id, { onDelete: "cascade" }),
    stepId: text(),
    role: llmRole().notNull(),
    purpose: llmPurpose().notNull(),
    provider: text().notNull(),
    model: text().notNull(),
    promptVersion: text().notNull(),
    attempt: smallint().notNull().default(1),
    status: llmCallStatus().notNull(),
    inputTokens: integer().notNull().default(0),
    cacheReadTokens: integer().notNull().default(0),
    cacheWriteTokens: integer().notNull().default(0),
    outputTokens: integer().notNull().default(0),
    reasoningTokens: integer(),
    costUsd: usd(),
    latencyMs: integer().notNull().default(0),
    finishReason: text(),
    errorCode: text(),
    promptText: text(),
    completionText: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index("llm_calls_run_idx").on(t.runId, t.createdAt),
    index("llm_calls_ref_idx").on(t.refType, t.refId),
    index("llm_calls_scenario_idx").on(t.scenarioId, t.createdAt),
    index("llm_calls_created_idx").on(t.createdAt.desc().nullsFirst()),
    // The health report's latest real-provider outcomes: a short scan even when every row is mock.
    index("llm_calls_real_created_idx")
      .on(t.createdAt.desc().nullsFirst())
      .where(sql`${t.provider} <> 'mock'`),
    // Cascade lookups only; most rows leave these null, so the indexes skip them.
    index("llm_calls_world_idx")
      .on(t.worldId)
      .where(sql`${t.worldId} is not null`),
    index("llm_calls_report_idx")
      .on(t.reportId)
      .where(sql`${t.reportId} is not null`),
    index("llm_calls_interview_idx")
      .on(t.interviewId)
      .where(sql`${t.interviewId} is not null`),
    costCheck("llm_calls", t.costUsd),
  ],
).enableRLS();

/**
 * DATA_MODEL.md section 4.22: the structured live log. `seq` (identity) is the primary key and the
 * polling cursor (plan decision: no separate uuid id, the identity is already unique).
 */
export const jobEvents = pgTable(
  "job_events",
  {
    seq: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    scenarioId: uuid()
      .notNull()
      .references(() => scenarios.id, { onDelete: "cascade" }),
    refType: jobRefType().notNull(),
    refId: uuid().notNull(),
    runId: uuid(),
    stepId: text(),
    level: jobLevel().notNull(),
    code: text().notNull(),
    message: text().notNull(),
    data: jsonb()
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [
    index("job_events_ref_idx").on(t.refType, t.refId, t.seq),
    index("job_events_run_idx")
      .on(t.runId, t.seq)
      .where(sql`${t.runId} is not null`),
    index("job_events_scenario_idx").on(t.scenarioId),
  ],
).enableRLS();
