import { createHash } from "node:crypto";

import { and, asc, count, eq, sql } from "drizzle-orm";

import type { SeedKind } from "@/lib/engine/schemas/enums";
import { ConflictError, LimitExceededError, NotFoundError } from "@/lib/utils/errors";

import type { Database } from "../client";
import { scenarios, seedDocuments } from "../schema";
import { firstOrThrow } from "./helpers";

export type SeedRecord = typeof seedDocuments.$inferSelect;
export interface NewSeedRecord {
  readonly scenarioId: string;
  readonly kind: SeedKind;
  readonly title: string;
  /** Normalised plain text from lib/ingest (NFC, LF line ends); raw bytes are never stored. */
  readonly contentText: string;
  readonly filename?: string | null;
  readonly mimeType?: string | null;
  readonly sourceUrl?: string | null;
  readonly finalUrl?: string | null;
  readonly fetchedAt?: Date | null;
  readonly byteSize?: number | null;
  readonly parseWarnings?: readonly string[];
  /** Derived columns; computed from contentText when absent. */
  readonly charCount?: number;
  readonly wordCount?: number;
  readonly tokenEstimate?: number;
  readonly contentHash?: string;
}
export interface SeedLimits {
  readonly maxSeeds: number;
  readonly maxSeedChars: number;
}

/** Derived columns of DATA_MODEL.md section 4.2. */
export function seedTextStats(contentText: string): {
  charCount: number;
  wordCount: number;
  tokenEstimate: number;
  contentHash: string;
} {
  const charCount = contentText.length;
  const trimmed = contentText.trim();
  return {
    charCount,
    wordCount: trimmed === "" ? 0 : trimmed.split(/\s+/).length,
    tokenEstimate: Math.ceil(charCount / 4),
    contentHash: createHash("sha256").update(contentText, "utf8").digest("hex"),
  };
}

/** A duplicate is a CONFLICT whatever the caps; then the seed count and the character total. */
async function assertSeedCapacity(
  tx: Database,
  input: NewSeedRecord,
  limits: SeedLimits,
  hash: string,
): Promise<void> {
  const [scenario] = await tx
    .select({ id: scenarios.id })
    .from(scenarios)
    .where(eq(scenarios.id, input.scenarioId))
    .for("update");
  if (!scenario) throw new NotFoundError("Scenario");
  const [duplicate] = await tx
    .select({ id: seedDocuments.id })
    .from(seedDocuments)
    .where(
      and(eq(seedDocuments.scenarioId, input.scenarioId), eq(seedDocuments.contentHash, hash)),
    );
  if (duplicate) {
    throw new ConflictError("This text is already a seed of the scenario.", "duplicate_seed");
  }
  const [totals] = await tx
    .select({
      seeds: count(),
      chars: sql<number>`coalesce(sum(${seedDocuments.charCount}), 0)::int`,
    })
    .from(seedDocuments)
    .where(eq(seedDocuments.scenarioId, input.scenarioId));
  const seeds = totals?.seeds ?? 0;
  const chars = (totals?.chars ?? 0) + input.contentText.length;
  if (seeds >= limits.maxSeeds) {
    throw new LimitExceededError(`A scenario can have at most ${limits.maxSeeds} seeds.`, {
      limit: "MAX_SEEDS",
      max: limits.maxSeeds,
      actual: seeds + 1,
    });
  }
  if (chars > limits.maxSeedChars) {
    throw new LimitExceededError(
      `Seed text is limited to ${limits.maxSeedChars} characters per scenario.`,
      { limit: "MAX_SEED_CHARS", max: limits.maxSeedChars, actual: chars },
    );
  }
}

/** Plain insert; callers check caps and duplicates first (API.md section 1.6). Stats default from the text. */
export async function insertSeed(db: Database, row: NewSeedRecord): Promise<SeedRecord> {
  const stats = seedTextStats(row.contentText);
  const values = {
    ...row,
    parseWarnings: [...(row.parseWarnings ?? [])],
    charCount: row.charCount ?? stats.charCount,
    wordCount: row.wordCount ?? stats.wordCount,
    tokenEstimate: row.tokenEstimate ?? stats.tokenEstimate,
    contentHash: row.contentHash ?? stats.contentHash,
  };
  return firstOrThrow(await db.insert(seedDocuments).values(values).returning(), "Seed document");
}

/** Checks seed count, total characters and duplicates in the insert transaction (DATA_MODEL.md 4.2). */
export async function insertSeedDocument(
  db: Database,
  input: NewSeedRecord,
  limits: SeedLimits,
): Promise<SeedRecord> {
  const stats = seedTextStats(input.contentText);
  return db.transaction(async (tx) => {
    await assertSeedCapacity(tx, input, limits, stats.contentHash);
    const rows = await tx
      .insert(seedDocuments)
      .values({ ...input, parseWarnings: [...(input.parseWarnings ?? [])], ...stats })
      .returning();
    return firstOrThrow(rows, "Seed document");
  });
}

export async function getSeedDocument(db: Database, id: string): Promise<SeedRecord | null> {
  const [row] = await db.select().from(seedDocuments).where(eq(seedDocuments.id, id));
  return row ?? null;
}

/** Creation order, which is also the chunking order (ENGINE.md section 2.1). */
export async function listSeedDocuments(db: Database, scenarioId: string): Promise<SeedRecord[]> {
  return db
    .select()
    .from(seedDocuments)
    .where(eq(seedDocuments.scenarioId, scenarioId))
    .orderBy(asc(seedDocuments.createdAt), asc(seedDocuments.id));
}

export async function deleteSeedDocument(db: Database, id: string): Promise<SeedRecord | null> {
  const [row] = await db.delete(seedDocuments).where(eq(seedDocuments.id, id)).returning();
  return row ?? null;
}

export async function markSeedsExtracted(
  db: Database,
  scenarioId: string,
  at: Date,
): Promise<number> {
  const rows = await db
    .update(seedDocuments)
    .set({ extractedAt: at })
    .where(eq(seedDocuments.scenarioId, scenarioId))
    .returning({ id: seedDocuments.id });
  return rows.length;
}
