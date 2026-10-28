import { and, count, eq, gte, inArray, max, sql } from "drizzle-orm";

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

/** A ledger row whose id the writer assigned, so a retried write of the same rows is idempotent. */
export type KeyedLlmCall = NewLlmCall & { readonly id: string };

/**
 * Idempotent ledger insert (T2.11c retry-once): rows keep their pre-assigned ids and an id that is
 * already stored is skipped (`ON CONFLICT DO NOTHING`). Returns the ids this call inserted, so the
 * caller charges only those.
 */
export async function insertLlmCallsOnce(
  db: Database,
  rows: readonly KeyedLlmCall[],
): Promise<string[]> {
  const inserted: string[] = [];
  for (const part of chunk(rows)) {
    const written = await db
      .insert(llmCalls)
      .values(part)
      .onConflictDoNothing({ target: llmCalls.id })
      .returning({ id: llmCalls.id });
    inserted.push(...written.map((r) => r.id));
  }
  return inserted;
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

export interface SpendSummary {
  readonly todayUsd: number;
  readonly monthUsd: number;
  readonly totalUsd: number;
}

const startOfUtcDay = (now: Date): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
const startOfUtcMonth = (now: Date): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

/** Ledger spend since the start of today and of this month (UTC) and all time (addendum G1, the masthead cost badge). */
export async function spendSummary(db: Database, now: Date = new Date()): Promise<SpendSummary> {
  const since = (from: Date) =>
    sql<number>`coalesce(sum(${llmCalls.costUsd}) filter (where ${gte(llmCalls.createdAt, from)}), 0)::float8`;
  const [row] = await db
    .select({
      todayUsd: since(startOfUtcDay(now)),
      monthUsd: since(startOfUtcMonth(now)),
      totalUsd: sql<number>`coalesce(sum(${llmCalls.costUsd}), 0)::float8`,
    })
    .from(llmCalls);
  return {
    todayUsd: row?.todayUsd ?? 0,
    monthUsd: row?.monthUsd ?? 0,
    totalUsd: row?.totalUsd ?? 0,
  };
}
