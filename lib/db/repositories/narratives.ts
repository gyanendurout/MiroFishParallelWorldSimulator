import { and, asc, eq } from "drizzle-orm";

import { RiskAssessmentSchema } from "@/lib/engine/schemas/narrative";

import type { Database } from "../client";
import { narratives } from "../schema";
import { parseForWrite } from "./helpers";

export type NarrativeRecord = typeof narratives.$inferSelect;
export type NewNarrativeRecord = Omit<
  typeof narratives.$inferInsert,
  "id" | "runId" | "round" | "createdAt"
>;

/** Replaces the narratives of one (run, round) in one transaction: re-running the step is idempotent. */
export async function replaceNarratives(
  db: Database,
  runId: string,
  round: number,
  rows: readonly NewNarrativeRecord[],
): Promise<NarrativeRecord[]> {
  return db.transaction(async (tx) => {
    await tx
      .delete(narratives)
      .where(and(eq(narratives.runId, runId), eq(narratives.round, round)));
    if (rows.length === 0) return [];
    const values = rows.map((row) => ({
      ...row,
      runId,
      round,
      risk: row.risk ? parseForWrite(RiskAssessmentSchema, row.risk) : null,
    }));
    return tx.insert(narratives).values(values).returning();
  });
}

export async function listNarratives(
  db: Database,
  runId: string,
  round?: number,
): Promise<NarrativeRecord[]> {
  const scope =
    round === undefined
      ? eq(narratives.runId, runId)
      : and(eq(narratives.runId, runId), eq(narratives.round, round));
  return db
    .select()
    .from(narratives)
    .where(scope)
    .orderBy(asc(narratives.round), asc(narratives.kind), asc(narratives.ordinal));
}
