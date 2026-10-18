import { index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { createdAt, id, textList } from "./columns";
import { seedKind } from "./enums";
import { scenarios } from "./scenarios";

/** DATA_MODEL.md section 4.2: extracted text only; raw bytes are never stored. */
export const seedDocuments = pgTable(
  "seed_documents",
  {
    id: id(),
    scenarioId: uuid()
      .notNull()
      .references(() => scenarios.id, { onDelete: "cascade" }),
    kind: seedKind().notNull(),
    title: text().notNull(),
    filename: text(),
    mimeType: text(),
    sourceUrl: text(),
    finalUrl: text(),
    fetchedAt: timestamp({ withTimezone: true }),
    byteSize: integer(),
    charCount: integer().notNull(),
    wordCount: integer().notNull(),
    tokenEstimate: integer().notNull(),
    contentText: text().notNull(),
    contentHash: text().notNull(),
    parseWarnings: textList(),
    extractedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("seeds_scenario_hash_uq").on(t.scenarioId, t.contentHash),
    index("seeds_scenario_idx").on(t.scenarioId, t.createdAt),
  ],
).enableRLS();
