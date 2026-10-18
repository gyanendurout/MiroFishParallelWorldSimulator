import { index, integer, jsonb, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";

import type { KgExtraction } from "@/lib/engine/schemas/knowledge";

import { createdAt } from "./columns";
import { scenarios } from "./scenarios";
import { seedDocuments } from "./seeds";

/** Per-chunk extractions between the parallel extract-batch-NN steps and merge-entities (plan decision D4; DATA_MODEL §4.3a). */
export const kgChunkExtractions = pgTable(
  "kg_chunk_extractions",
  {
    scenarioId: uuid()
      .notNull()
      .references(() => scenarios.id, { onDelete: "cascade" }),
    seedDocumentId: uuid()
      .notNull()
      .references(() => seedDocuments.id, { onDelete: "cascade" }),
    chunkIndex: integer().notNull(),
    extraction: jsonb().$type<KgExtraction>().notNull(),
    model: text().notNull(),
    promptVersion: text().notNull(),
    createdAt: createdAt(),
  },
  // The seed-document foreign key cascades, so it leads an index like Phase 1's (T1.1 review I-3).
  (t) => [
    primaryKey({
      name: "kg_chunk_extractions_pk",
      columns: [t.scenarioId, t.seedDocumentId, t.chunkIndex],
    }),
    index("kg_chunk_extractions_seed_idx").on(t.seedDocumentId),
  ],
).enableRLS();
