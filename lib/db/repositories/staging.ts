// lib/db/repositories/staging.ts — knowledge staging rows (plan decision D4)
import { asc, eq } from "drizzle-orm";

import { KgExtractionSchema } from "@/lib/engine/schemas/knowledge";

import type { Database } from "../client";
import { kgChunkExtractions } from "../schema";
import { chunk, excludedSet, parseForWrite, parseJson } from "./helpers";

export type KgChunkExtractionRecord = typeof kgChunkExtractions.$inferSelect;
export type NewKgChunkExtractionRecord = Omit<typeof kgChunkExtractions.$inferInsert, "createdAt">;

const WHERE = "kg_chunk_extractions.extraction";

/** A retried extract-batch step overwrites its own rows (primary key scenario, seed document, chunk); a bad extraction is VALIDATION (parseForWrite). */
export async function upsertStaging(
  db: Database,
  rows: readonly NewKgChunkExtractionRecord[],
): Promise<number> {
  for (const part of chunk(rows)) {
    await db
      .insert(kgChunkExtractions)
      .values(
        part.map((r) => ({ ...r, extraction: parseForWrite(KgExtractionSchema, r.extraction) })),
      )
      .onConflictDoUpdate({
        target: [
          kgChunkExtractions.scenarioId,
          kgChunkExtractions.seedDocumentId,
          kgChunkExtractions.chunkIndex,
        ],
        set: excludedSet(kgChunkExtractions, ["extraction", "model", "promptVersion"]),
      });
  }
  return rows.length;
}

/** Seed documents in creation order (UUID v7 ids), then chunk index. */
export async function listStaging(
  db: Database,
  scenarioId: string,
): Promise<KgChunkExtractionRecord[]> {
  const rows = await db
    .select()
    .from(kgChunkExtractions)
    .where(eq(kgChunkExtractions.scenarioId, scenarioId))
    .orderBy(asc(kgChunkExtractions.seedDocumentId), asc(kgChunkExtractions.chunkIndex));
  return rows.map((r) => ({
    ...r,
    extraction: parseJson(KgExtractionSchema, r.extraction, WHERE),
  }));
}

export async function clearStaging(db: Database, scenarioId: string): Promise<void> {
  await db.delete(kgChunkExtractions).where(eq(kgChunkExtractions.scenarioId, scenarioId));
}
