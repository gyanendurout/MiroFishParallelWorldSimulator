import { and, asc, desc, eq, gte, lte } from "drizzle-orm";

import type { RoundStatus } from "@/lib/engine/schemas/enums";
import { RoundMetricsSchema, type RoundMetrics } from "@/lib/engine/schemas/metrics";
import { NotFoundError } from "@/lib/utils/errors";

import type { Database } from "../client";
import { agentStates, agents, runRounds } from "../schema";
import { ROUND_TRANSITIONS, assertTransition } from "../transitions";
import { chunk, excludedSet, firstOrThrow, parseForWrite } from "./helpers";

export type RoundRecord = typeof runRounds.$inferSelect;
export type AgentStateRecord = typeof agentStates.$inferSelect;
export type NewAgentStateRecord = Omit<typeof agentStates.$inferInsert, "createdAt">;
export interface RoundPatch {
  readonly status?: RoundStatus;
  readonly activeCount?: number;
  readonly plannedBatches?: number;
  readonly completedBatches?: number;
  readonly llmCalls?: number;
  readonly costUsd?: number;
  readonly metrics?: RoundMetrics;
  readonly startedAt?: Date;
  readonly settledAt?: Date;
}

/** `init` inserts one pending row per round (0 = baseline); re-running init keeps existing rows. */
export async function insertPendingRounds(
  db: Database,
  runId: string,
  rounds: readonly { round: number; simStartMinute: number; hours: number }[],
): Promise<void> {
  if (rounds.length === 0) return;
  await db
    .insert(runRounds)
    .values(rounds.map((r) => ({ ...r, runId })))
    .onConflictDoNothing();
}

export async function updateRound(
  db: Database,
  runId: string,
  round: number,
  patch: RoundPatch,
): Promise<RoundRecord> {
  return db.transaction(async (tx) => {
    const key = and(eq(runRounds.runId, runId), eq(runRounds.round, round));
    const [current] = await tx
      .select({ status: runRounds.status })
      .from(runRounds)
      .where(key)
      .for("update");
    if (!current) throw new NotFoundError(`Round ${round} of the run`);
    if (patch.status) assertTransition("round", ROUND_TRANSITIONS, current.status, patch.status);
    const metrics = patch.metrics
      ? { metrics: parseForWrite(RoundMetricsSchema, patch.metrics) }
      : {};
    return firstOrThrow(
      await tx
        .update(runRounds)
        .set({ ...patch, ...metrics })
        .where(key)
        .returning(),
      "Round",
    );
  });
}

/** Rounds of a replica in order, optionally limited to `from`..`to` (inclusive). */
export async function listRoundRange(
  db: Database,
  runId: string,
  range: { readonly from?: number; readonly to?: number } = {},
): Promise<RoundRecord[]> {
  const scope = and(
    eq(runRounds.runId, runId),
    range.from === undefined ? undefined : gte(runRounds.round, range.from),
    range.to === undefined ? undefined : lte(runRounds.round, range.to),
  );
  return db.select().from(runRounds).where(scope).orderBy(asc(runRounds.round));
}

const STATE_COLUMNS = [
  "awareness",
  "sentiment",
  "intent",
  "confidence",
  "stanceText",
  "aware",
  "evidence",
  "llmAwareness",
  "llmSentiment",
  "llmIntent",
  "fjSentiment",
  "fjIntent",
  "shadowAwareness",
  "shadowSentiment",
  "shadowIntent",
  "active",
  "exposed",
  "lastActiveRound",
  "activeTurns",
  "turnStatus",
  "innerThought",
  "memoryNote",
  "memorySummary",
] as const;

/** Upsert on (run_id, agent_id, round): batch and settle steps rewrite the same rows on retry. */
export async function upsertAgentStates(
  db: Database,
  rows: readonly NewAgentStateRecord[],
): Promise<number> {
  for (const part of chunk(rows, 300)) {
    await db
      .insert(agentStates)
      .values(part)
      .onConflictDoUpdate({
        target: [agentStates.runId, agentStates.agentId, agentStates.round],
        set: excludedSet(agentStates, STATE_COLUMNS),
      });
  }
  return rows.length;
}

/** Every agent's state for one round (agent_states_round_idx). */
export async function listAgentStates(
  db: Database,
  runId: string,
  round: number,
): Promise<AgentStateRecord[]> {
  const rows = await db
    .select({ state: agentStates })
    .from(agentStates)
    .innerJoin(agents, eq(agents.id, agentStates.agentId))
    .where(and(eq(agentStates.runId, runId), eq(agentStates.round, round)))
    .orderBy(asc(agents.index));
  return rows.map((row) => row.state);
}

/** One agent's trajectory, newest round first (interviews, resume, memory). */
export async function listAgentStateHistory(
  db: Database,
  runId: string,
  agentId: string,
): Promise<AgentStateRecord[]> {
  return db
    .select()
    .from(agentStates)
    .where(and(eq(agentStates.runId, runId), eq(agentStates.agentId, agentId)))
    .orderBy(desc(agentStates.round));
}
