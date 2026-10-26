// lib/engine/runs/gates.ts
import { meanCost, priceFor, projectBatchCost, wouldExceedCap, type TokenPrice } from "@/lib/ai/cost";
import type { Repositories, RunRecord } from "@/lib/db/repositories";
import type { LlmPurpose } from "@/lib/engine/schemas";

import type { EngineContext } from "../context";
import { must } from "../guards";

/** ENGINE §16.3 token assumptions per call (shared with the estimate). */
export const turnUsd = (p: TokenPrice): number => (850 * p.cacheRead + 900 * p.input + 250 * p.output) / 1e6;
export const summaryUsd = (p: TokenPrice): number => (600 * p.input + 150 * p.output) / 1e6;
export const narrativesUsd = (p: TokenPrice): number => (9_000 * p.input + 1_500 * p.output) / 1e6;
export const prefixWriteUsd = (p: TokenPrice): number => (900 * p.cacheWrite) / 1e6;

export type StopReason = "cancelled" | "cost_cap" | "group_cost_cap" | "step_budget";
export type CostGate = { readonly stop: "cost_cap" | "group_cost_cap" | null; readonly costSoFarUsd: number; readonly groupCostUsd: number; readonly projectedUsd: number; readonly capUsd: number };
export type GateWork = { readonly turns: number; readonly summaries: number; readonly narratives: number };

/**
 * Every step's first check (ENGINE §16.5 cancel gate): the optimistic cancel already moved the run out of `running`.
 * The dispatchCount fence (G7 ruling): a job started for an earlier dispatch stops too, so an old execution that is still
 * running after a cancel and resume never writes into the new dispatch's rounds. Jobs pass the count of their dispatch.
 */
export function isStopped(run: Pick<RunRecord, "status" | "cancelRequested" | "dispatchCount">, dispatchCount?: number): boolean {
  return run.cancelRequested || run.status !== "running" || (dispatchCount !== undefined && run.dispatchCount !== dispatchCount);
}

/**
 * The fence inside a write transaction (review C1): locks the run row and reports whether a newer dispatch owns the run,
 * so a step whose model calls outlived its dispatch writes nothing. Call it first in the step's write transaction.
 */
export async function supersededInTx(tx: Repositories, runId: string, dispatchCount: number | undefined): Promise<boolean> {
  if (dispatchCount === undefined) return false;
  const run = await tx.runs.lockForUpdate(runId);
  return run === null || run.dispatchCount !== dispatchCount;
}

/** The step input every run step accepts: the job's dispatch (absent when a test drives the steps without a job). */
export type DispatchFence = { readonly dispatchCount?: number };

/** ENGINE §16.4: this run's ledger means per purpose (the price-table estimate until 5 calls exist) × the work about to start. */
async function projectedUsd(ctx: EngineContext, run: RunRecord, work: GateWork): Promise<number> {
  const price = (model: string): TokenPrice => priceFor(model, ctx.env.AI_MODEL_PRICES_JSON).price;
  const costs = await ctx.repos.llmCalls.costsByRun(run.id);
  const of = (purpose: LlmPurpose): number[] => costs.filter((c) => c.purpose === purpose).map((c) => c.costUsd);
  const agent = price(run.config.models.agent);
  const batch = projectBatchCost({ turns: work.turns, summaries: work.summaries, meanTurnUsd: meanCost(of("agent_turn"), turnUsd(agent)), meanSummaryUsd: meanCost(of("memory_summary"), summaryUsd(agent)) });
  return batch + work.narratives * meanCost(of("narratives"), narrativesUsd(price(run.config.models.analyst)));
}

/** The replica cap first, then the group cap, on the ledger-charged costs (D49). */
export async function checkCostGate(ctx: EngineContext, run: RunRecord, work: GateWork): Promise<CostGate> {
  const [fresh, group, projected] = await Promise.all([ctx.repos.runs.findById(run.id), ctx.repos.runGroups.findById(run.runGroupId), projectedUsd(ctx, run, work)]);
  const base = { costSoFarUsd: must(fresh, "Run").costUsd, groupCostUsd: must(group, "Run group").costUsd, projectedUsd: projected };
  if (wouldExceedCap(base.costSoFarUsd, projected, run.config.maxCostUsd)) return { ...base, stop: "cost_cap", capUsd: run.config.maxCostUsd };
  if (wouldExceedCap(base.groupCostUsd, projected, run.config.maxGroupCostUsd)) return { ...base, stop: "group_cost_cap", capUsd: run.config.maxGroupCostUsd };
  return { ...base, stop: null, capUsd: run.config.maxCostUsd };
}

/** API §6.3: 2 + Σ_r (2 + B_r) + K. */
export function stepsPlanned(input: { readonly batchesPerRound: readonly number[]; readonly narrativeSteps: number }): number {
  return 2 + input.batchesPerRound.reduce((s, b) => s + 2 + b, 0) + input.narrativeSteps;
}

/** ENGINE §14 cadence: every `every` rounds and the final round (once). */
export function narrativeRounds(totalRounds: number, every: number): number[] {
  return Array.from({ length: totalRounds }, (_, i) => i + 1).filter((r) => r % every === 0 || r === totalRounds);
}
