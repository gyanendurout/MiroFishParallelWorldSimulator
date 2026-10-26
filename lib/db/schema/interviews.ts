import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import type { ErrorInfo, JobProgress } from "@/lib/engine/schemas/common";
import type {
  ChatTurn,
  PanelAnswerRecord,
  PanelDefinition,
  PanelResults,
} from "@/lib/engine/schemas/interview";

import { agents } from "./agents";
import { costCheck, createdAt, id, updatedAt, usd, uuidList } from "./columns";
import { interviewKind, interviewStatus } from "./enums";
import { runGroups, runs } from "./runs";
import { scenarios } from "./scenarios";

/** DATA_MODEL.md section 4.20: chats and panel surveys; they never write simulation tables. */
export const interviews = pgTable(
  "interviews",
  {
    id: id(),
    scenarioId: uuid()
      .notNull()
      .references(() => scenarios.id, { onDelete: "cascade" }),
    runGroupId: uuid()
      .notNull()
      .references(() => runGroups.id, { onDelete: "cascade" }),
    runId: uuid()
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    kind: interviewKind().notNull(),
    status: interviewStatus().notNull(),
    agentId: uuid().references(() => agents.id, { onDelete: "cascade" }),
    title: text().notNull(),
    panel: jsonb().$type<PanelDefinition>(),
    agentIds: uuidList(),
    transcript: jsonb()
      .$type<ChatTurn[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    answers: jsonb()
      .$type<PanelAnswerRecord[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    results: jsonb().$type<PanelResults>(),
    /** JobProgress like every other job (done = answers so far; plan decision). */
    progress: jsonb().$type<JobProgress>(),
    modelIds: jsonb()
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    promptVersion: text().notNull(),
    seed: integer().notNull(),
    /** Panel only: ordinal among the replica's panels, fixed at creation; keys every panel random stream. */
    seedOrdinal: integer(),
    costUsd: usd(),
    error: jsonb().$type<ErrorInfo>(),
    requestId: uuid(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("interviews_group_idx").on(t.runGroupId, t.createdAt.desc().nullsFirst()),
    index("interviews_run_idx").on(t.runId),
    index("interviews_scenario_idx").on(t.scenarioId),
    index("interviews_agent_idx").on(t.agentId),
    uniqueIndex("interviews_request_uq")
      .on(t.requestId)
      .where(sql`${t.requestId} is not null`),
    uniqueIndex("interviews_panel_ordinal_uq")
      .on(t.runId, t.seedOrdinal)
      .where(sql`${t.seedOrdinal} is not null`),
    costCheck("interviews", t.costUsd),
  ],
).enableRLS();
