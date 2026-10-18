import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { ErrorInfo, JobProgress } from "@/lib/engine/schemas/common";
import type { KnowledgeStats } from "@/lib/engine/schemas/knowledge";
import type { ScenarioSettings } from "@/lib/engine/schemas/scenario";

import { createdAt, id, updatedAt } from "./columns";
import { scenarioStatus, scenarioTemplate } from "./enums";

/** DATA_MODEL.md section 4.1: one question and everything derived from it. */
export const scenarios = pgTable(
  "scenarios",
  {
    id: id(),
    title: text().notNull(),
    question: text().notNull(),
    description: text(),
    template: scenarioTemplate().notNull(),
    status: scenarioStatus().notNull().default("draft"),
    subjectHint: text(),
    seed: integer().notNull(),
    settings: jsonb()
      .$type<ScenarioSettings>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    knowledgeStale: boolean().notNull().default(false),
    knowledgeStats: jsonb().$type<KnowledgeStats>(),
    progress: jsonb().$type<JobProgress>(),
    exampleKey: text(),
    error: jsonb().$type<ErrorInfo>(),
    requestId: uuid(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("scenarios_updated_idx").on(t.updatedAt.desc().nullsFirst()),
    uniqueIndex("scenarios_example_key_uq")
      .on(t.exampleKey)
      .where(sql`${t.exampleKey} is not null`),
    uniqueIndex("scenarios_request_uq")
      .on(t.requestId)
      .where(sql`${t.requestId} is not null`),
  ],
).enableRLS();
