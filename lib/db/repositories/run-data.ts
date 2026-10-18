// lib/db/repositories/run-data.ts — a run's reactions, exposures and ledger rows; ledger sums; the round reset of plan decision D11
import { and, asc, between, count, eq, like, sql } from "drizzle-orm";

import { WorldVarsSchema, type WorldVars } from "@/lib/engine/schemas/common";
import type { JobRefType } from "@/lib/engine/schemas/enums";
import { RunConfigSchema, type RunConfig } from "@/lib/engine/schemas/run";

import type { Database } from "../client";
import {
  agentFollows,
  agentStates,
  exposures,
  llmCalls,
  narratives,
  posts,
  reactions,
  runGroups,
  runs,
} from "../schema";
import { assertSpend, parseForWrite } from "./helpers";
import type { LlmCall } from "./llm-calls";
import type { ExposureRecord, ReactionRecord } from "./posts";

export type RoundWindow = { readonly fromRound: number; readonly toRound: number };

/** Round, post, agent order (engagement counts as of a round, D10; the canonical export). */
export async function listRunReactions(
  db: Database,
  runId: string,
  range: RoundWindow,
): Promise<ReactionRecord[]> {
  return db
    .select()
    .from(reactions)
    .where(
      and(eq(reactions.runId, runId), between(reactions.round, range.fromRound, range.toRound)),
    )
    .orderBy(asc(reactions.round), asc(reactions.postId), asc(reactions.agentId));
}

/** Round, agent order (settle, metrics, the canonical export). */
export async function listRunExposures(
  db: Database,
  runId: string,
  range: RoundWindow,
): Promise<ExposureRecord[]> {
  return db
    .select()
    .from(exposures)
    .where(
      and(eq(exposures.runId, runId), between(exposures.round, range.fromRound, range.toRound)),
    )
    .orderBy(asc(exposures.round), asc(exposures.agentId));
}

/** The cost gate's running means (ENGINE §16.4): purpose and cost of each of the run's ledger rows, nothing else. */
export async function listRunCallCosts(
  db: Database,
  runId: string,
): Promise<{ purpose: LlmCall["purpose"]; costUsd: number }[]> {
  return db
    .select({ purpose: llmCalls.purpose, costUsd: llmCalls.costUsd })
    .from(llmCalls)
    .where(eq(llmCalls.runId, runId))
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

/** D49: an owner's spend is read back from the ledger (every attempt, failed ones included), optionally for one step-name prefix. */
export async function sumLedger(
  db: Database,
  filter: { readonly refType: JobRefType; readonly refId: string; readonly stepPrefix?: string },
): Promise<{ costUsd: number; calls: number }> {
  const step =
    filter.stepPrefix === undefined ? undefined : like(llmCalls.stepId, `${filter.stepPrefix}%`);
  const [row] = await db
    .select({ costUsd: sql<number>`coalesce(sum(${llmCalls.costUsd}), 0)::float8`, calls: count() })
    .from(llmCalls)
    .where(and(eq(llmCalls.refType, filter.refType), eq(llmCalls.refId, filter.refId), step));
  return { costUsd: row?.costUsd ?? 0, calls: row?.calls ?? 0 };
}

/** D49: a run's spend also counts on its group (run_groups.cost_usd = Σ runs.cost_usd, DATA_MODEL §4.10); one statement. */
export async function addGroupCostOfRun(db: Database, runId: string, usd: number): Promise<void> {
  assertSpend(usd, "run group cost");
  if (usd === 0) return;
  await db
    .update(runGroups)
    .set({ costUsd: sql`${runGroups.costUsd} + ${usd}` })
    .where(
      eq(runGroups.id, sql`(select ${runs.runGroupId} from ${runs} where ${runs.id} = ${runId})`),
    );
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
  if (Object.keys(checked).length > 0) await db.update(runs).set(checked).where(eq(runs.id, runId));
}

/** D11: a resumed or retried round starts from nothing; rounds before it are never touched. Call inside a transaction. */
export async function resetRunRound(db: Database, runId: string, round: number): Promise<void> {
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
}
