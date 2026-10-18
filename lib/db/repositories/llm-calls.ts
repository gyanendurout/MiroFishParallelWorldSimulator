import { and, count, eq, inArray, max, sql } from "drizzle-orm";

import type { Database } from "../client";
import { llmCalls } from "../schema";
import { chunk } from "./helpers";

export type LlmCall = typeof llmCalls.$inferSelect;
export type NewLlmCall = Omit<typeof llmCalls.$inferInsert, "id" | "createdAt">;

/** Append-only ledger: every attempt is a row (DATA_MODEL.md section 4.21). */
export async function insertLlmCalls(db: Database, rows: readonly NewLlmCall[]): Promise<number> {
  for (const part of chunk(rows)) await db.insert(llmCalls).values(part);
  return rows.length;
}

/** Sum of a run's ledger; `runs.cost_usd` must equal it within $0.0001. */
export async function sumRunCost(
  db: Database,
  runId: string,
): Promise<{ costUsd: number; calls: number }> {
  const [row] = await db
    .select({ costUsd: sql<number>`coalesce(sum(${llmCalls.costUsd}), 0)::float8`, calls: count() })
    .from(llmCalls)
    .where(eq(llmCalls.runId, runId));
  return { costUsd: row?.costUsd ?? 0, calls: row?.calls ?? 0 };
}

/**
 * Latest successful and failed real-provider calls, for the health report (API.md section 4.2). The
 * provider filter is written like the predicate of `llm_calls_real_created_idx`, so each lookup is a
 * short scan of that partial index even when every row is a mock call.
 */
export async function lastCallOutcomes(
  db: Database,
): Promise<{ lastSuccessAt: Date | null; lastErrorAt: Date | null }> {
  const real = sql`${llmCalls.provider} <> 'mock'`;
  const [ok] = await db
    .select({ at: max(llmCalls.createdAt) })
    .from(llmCalls)
    .where(and(real, inArray(llmCalls.status, ["ok", "repaired"])));
  const [bad] = await db
    .select({ at: max(llmCalls.createdAt) })
    .from(llmCalls)
    .where(and(real, eq(llmCalls.status, "failed")));
  return { lastSuccessAt: ok?.at ?? null, lastErrorAt: bad?.at ?? null };
}
