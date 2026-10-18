import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { ErrorInfo, JobProgress } from "@/lib/engine/schemas/common";
import type { PopulationSpec } from "@/lib/engine/schemas/population";
import type { WorldStats } from "@/lib/engine/schemas/world";

import { costCheck, createdAt, id, timestampMs, updatedAt, usd } from "./columns";
import { worldSpecSource, worldStatus } from "./enums";
import { scenarios } from "./scenarios";

/** DATA_MODEL.md section 4.6: one sampled population over a scenario (versioned on rebuild). */
export const worlds = pgTable(
  "worlds",
  {
    id: id(),
    scenarioId: uuid()
      .notNull()
      .references(() => scenarios.id, { onDelete: "cascade" }),
    name: text().notNull(),
    version: smallint().notNull().default(1),
    status: worldStatus().notNull().default("queued"),
    seed: integer().notNull(),
    targetSize: integer().notNull(),
    spec: jsonb().$type<PopulationSpec>(),
    specSource: worldSpecSource().notNull(),
    parentWorldId: uuid().references((): AnyPgColumn => worlds.id, { onDelete: "set null" }),
    stats: jsonb().$type<WorldStats>(),
    progress: jsonb().$type<JobProgress>(),
    modelIds: jsonb()
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    promptVersions: jsonb()
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    costUsd: usd(),
    error: jsonb().$type<ErrorInfo>(),
    requestId: uuid(),
    builtAt: timestampMs(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("worlds_scenario_idx").on(t.scenarioId, t.createdAt.desc().nullsFirst()),
    uniqueIndex("worlds_request_uq")
      .on(t.requestId)
      .where(sql`${t.requestId} is not null`),
    costCheck("worlds", t.costUsd),
  ],
).enableRLS();
