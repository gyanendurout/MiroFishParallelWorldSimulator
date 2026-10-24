// lib/db/repositories/run-data.ts — a run's reactions, exposures and ledger rows; ledger sums; the round reset of plan decision D11
import { and, asc, between, count, eq, inArray, ne, sql } from "drizzle-orm";

import { WorldVarsSchema, type WorldVars } from "@/lib/engine/schemas/common";
import type { JobRefType } from "@/lib/engine/schemas/enums";
import { RunConfigSchema, type RunConfig } from "@/lib/engine/schemas/run";
import { NotFoundError, ValidationError } from "@/lib/utils/errors";

import type { Database } from "../client";
import {
  agentFollows,
  agentStates,
  agents,
  exposures,
  llmCalls,
  narratives,
  posts,
  reactions,
  runGroups,
  runRounds,
  runs,
} from "../schema";
import { assertSpend, parseForWrite } from "./helpers";
import type { LlmCall } from "./llm-calls";
import type { ExposureRecord, ReactionRecord } from "./posts";

export type RoundWindow = { readonly fromRound: number; readonly toRound: number };

/**
 * Total order (round, post seq, agent index), never id order (DATA_MODEL.md section 9 rule 4): engagement
 * counts as of a round (D10) and the canonical export. There is one reaction kind, so the order is total.
 */
export async function listRunReactions(
  db: Database,
  runId: string,
  range: RoundWindow,
): Promise<ReactionRecord[]> {
  const rows = await db
    .select({ reaction: reactions })
    .from(reactions)
    .innerJoin(posts, eq(posts.id, reactions.postId))
    .innerJoin(agents, eq(agents.id, reactions.agentId))
    .where(
      and(eq(reactions.runId, runId), between(reactions.round, range.fromRound, range.toRound)),
    )
    .orderBy(asc(reactions.round), asc(posts.seq), asc(agents.index));
  return rows.map((row) => row.reaction);
}

/** Total order (round, agent index), never id order (settle, metrics, the canonical export). */
export async function listRunExposures(
  db: Database,
  runId: string,
  range: RoundWindow,
): Promise<ExposureRecord[]> {
  const rows = await db
    .select({ exposure: exposures })
    .from(exposures)
    .innerJoin(agents, eq(agents.id, exposures.agentId))
    .where(
      and(eq(exposures.runId, runId), between(exposures.round, range.fromRound, range.toRound)),
    )
    .orderBy(asc(exposures.round), asc(agents.index));
  return rows.map((row) => row.exposure);
}

/** The cost gate's running means (ENGINE §16.4): purpose and cost of each answered call (ok or repaired), so failed attempts never pull a mean down. */
export async function listRunCallCosts(
  db: Database,
  runId: string,
): Promise<{ purpose: LlmCall["purpose"]; costUsd: number }[]> {
  return db
    .select({ purpose: llmCalls.purpose, costUsd: llmCalls.costUsd })
    .from(llmCalls)
    .where(and(eq(llmCalls.runId, runId), inArray(llmCalls.status, ["ok", "repaired"])))
    .orderBy(asc(llmCalls.createdAt), asc(llmCalls.id));
}

/** The run's ledger in insertion order (invariant 4 of ENGINE §21.2, the canonical export). */
export async function listRunLlmCalls(db: Database, runId: string): Promise<LlmCall[]> {
  return db
    .select()
    .from(llmCalls)
    .where(eq(llmCalls.runId, runId))
    .orderBy(asc(llmCalls.createdAt), asc(llmCalls.id));
}

/**
 * D49: an owner's spend is read back from the ledger (every attempt, failed ones included), optionally for
 * one step-name prefix, matched literally with starts_with (LIKE reads `_` and `%` as wildcards).
 */
export async function sumLedger(
  db: Database,
  filter: { readonly refType: JobRefType; readonly refId: string; readonly stepPrefix?: string },
): Promise<{ costUsd: number; calls: number }> {
  const step =
    filter.stepPrefix === undefined
      ? undefined
      : sql`starts_with(${llmCalls.stepId}, ${filter.stepPrefix})`;
  const [row] = await db
    .select({ costUsd: sql<number>`coalesce(sum(${llmCalls.costUsd}), 0)::float8`, calls: count() })
    .from(llmCalls)
    .where(and(eq(llmCalls.refType, filter.refType), eq(llmCalls.refId, filter.refId), step));
  return { costUsd: row?.costUsd ?? 0, calls: row?.calls ?? 0 };
}

/**
 * D49: a run's spend also counts on its group (run_groups.cost_usd = Σ runs.cost_usd, DATA_MODEL §4.10).
 * One statement, also for a zero amount, so a missing run is refused (NOT_FOUND) whatever the amount.
 */
export async function addGroupCostOfRun(db: Database, runId: string, usd: number): Promise<void> {
  assertSpend(usd, "run group cost");
  const updated = await db
    .update(runGroups)
    .set({ costUsd: sql`${runGroups.costUsd} + ${usd}` })
    .where(
      eq(runGroups.id, sql`(select ${runs.runGroupId} from ${runs} where ${runs.id} = ${runId})`),
    )
    .returning({ id: runGroups.id });
  if (updated.length === 0) throw new NotFoundError("Run");
}

/** Run columns RunPatch cannot write: the current world variables, config.promptVersions, and clearing completed_at on resume. */
export async function updateRunState(
  db: Database,
  runId: string,
  patch: {
    readonly worldVars?: WorldVars;
    readonly config?: RunConfig;
    readonly completedAt?: null;
  },
): Promise<void> {
  const checked = {
    ...(patch.worldVars ? { worldVars: parseForWrite(WorldVarsSchema, patch.worldVars) } : {}),
    ...(patch.config ? { config: parseForWrite(RunConfigSchema, patch.config) } : {}),
    ...(patch.completedAt === null ? { completedAt: null } : {}),
  };
  const found =
    Object.keys(checked).length > 0
      ? await db.update(runs).set(checked).where(eq(runs.id, runId)).returning({ id: runs.id })
      : await db.select({ id: runs.id }).from(runs).where(eq(runs.id, runId));
  if (found.length === 0) throw new NotFoundError("Run");
}

/**
 * D11: a resumed or retried round starts from nothing; rounds before it are never touched. Round 0 holds
 * the run's seed-post copies (materialised once by init), so only rounds 1 and later can be reset. The
 * run_rounds row is kept but returned to `pending` with counters, metrics and timestamps cleared (the only
 * backwards move: a replica can stop after settle and before narratives, DATA_MODEL §8.3). Call inside a transaction.
 */
export async function resetRunRound(db: Database, runId: string, round: number): Promise<void> {
  if (!Number.isInteger(round) || round < 1) {
    throw new ValidationError("Only a simulated round (1 or later) can be reset.", {
      reason: "invalid_round",
      round,
    });
  }
  await db.delete(reactions).where(and(eq(reactions.runId, runId), eq(reactions.round, round)));
  await db.delete(exposures).where(and(eq(exposures.runId, runId), eq(exposures.round, round)));
  await db.delete(narratives).where(and(eq(narratives.runId, runId), eq(narratives.round, round)));
  await db
    .delete(agentFollows)
    .where(and(eq(agentFollows.runId, runId), eq(agentFollows.round, round)));
  await db
    .delete(agentStates)
    .where(and(eq(agentStates.runId, runId), eq(agentStates.round, round)));
  await db.delete(posts).where(and(eq(posts.runId, runId), eq(posts.round, round)));
  await db
    .update(runRounds)
    .set({
      status: "pending",
      activeCount: 0,
      plannedBatches: 0,
      completedBatches: 0,
      llmCalls: 0,
      costUsd: 0,
      metrics: null,
      startedAt: null,
      settledAt: null,
    })
    .where(and(eq(runRounds.runId, runId), eq(runRounds.round, round)));
}

/**
 * A retried round-RR-batch-BB replaces its agents' actions: their round-r posts (never event posts), likes and
 * follows of this replica are deleted before the batch writes again, so a retry whose replies differ adds nothing
 * stale. Same-round posts are invisible to the round's turns, so nothing else references them. Call inside a transaction.
 */
export async function clearRoundTurns(
  db: Database,
  runId: string,
  round: number,
  agentIds: readonly string[],
): Promise<void> {
  if (agentIds.length === 0) return;
  const ids = [...agentIds];
  await db
    .delete(reactions)
    .where(and(eq(reactions.runId, runId), eq(reactions.round, round), inArray(reactions.agentId, ids)));
  await db
    .delete(agentFollows)
    .where(
      and(eq(agentFollows.runId, runId), eq(agentFollows.round, round), inArray(agentFollows.followerId, ids)),
    );
  await db
    .delete(posts)
    .where(
      and(eq(posts.runId, runId), eq(posts.round, round), ne(posts.kind, "event"), inArray(posts.authorAgentId, ids)),
    );
}
