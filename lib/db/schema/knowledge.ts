import { sql } from "drizzle-orm";
import {
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import type { SourceRef } from "@/lib/engine/schemas/knowledge";

import { createdAt, id, textList, uuidList } from "./columns";
import { entityType } from "./enums";
import { scenarios } from "./scenarios";
import { seedDocuments } from "./seeds";

const scenarioRef = () =>
  uuid()
    .notNull()
    .references(() => scenarios.id, { onDelete: "cascade" });

/** DATA_MODEL.md sections 4.3-4.5: the merged knowledge graph of a scenario. */
export const entities = pgTable(
  "entities",
  {
    id: id(),
    scenarioId: scenarioRef(),
    name: text().notNull(),
    normalizedName: text().notNull(),
    type: entityType().notNull(),
    aliases: textList(),
    description: text().notNull().default(""),
    mentions: integer().notNull().default(1),
    salience: doublePrecision().notNull(),
    sourceRefs: jsonb()
      .$type<SourceRef[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    model: text().notNull(),
    promptVersion: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("entities_scenario_type_name_uq").on(t.scenarioId, t.type, t.normalizedName),
    index("entities_salience_idx").on(t.scenarioId, t.salience.desc().nullsFirst()),
  ],
).enableRLS();

export const relations = pgTable(
  "relations",
  {
    id: id(),
    scenarioId: scenarioRef(),
    sourceEntityId: uuid()
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
    targetEntityId: uuid()
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
    type: text().notNull(),
    description: text().notNull().default(""),
    weight: doublePrecision().notNull().default(1),
    sourceRefs: jsonb()
      .$type<SourceRef[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [
    unique("relations_uq").on(t.scenarioId, t.sourceEntityId, t.targetEntityId, t.type),
    index("relations_scenario_idx").on(t.scenarioId),
    index("relations_source_idx").on(t.sourceEntityId),
    index("relations_target_idx").on(t.targetEntityId),
    check("relations_no_self_loop", sql`${t.sourceEntityId} <> ${t.targetEntityId}`),
  ],
).enableRLS();

export const facts = pgTable(
  "facts",
  {
    id: id(),
    scenarioId: scenarioRef(),
    statement: text().notNull(),
    entityIds: uuidList(),
    seedDocumentId: uuid().references(() => seedDocuments.id, { onDelete: "set null" }),
    chunkIndex: integer().notNull(),
    quote: text().notNull(),
    confidence: doublePrecision().notNull(),
    salience: doublePrecision().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("facts_salience_idx").on(t.scenarioId, t.salience.desc().nullsFirst()),
    index("facts_seed_document_idx").on(t.seedDocumentId),
  ],
).enableRLS();
