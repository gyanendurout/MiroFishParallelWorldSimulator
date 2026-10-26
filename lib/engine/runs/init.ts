// lib/engine/runs/init.ts
import { PROMPT_VERSION as AGENT_TURN_VERSION } from "@/lib/ai/prompts/agent-turn";
import { PROMPT_VERSION as MEMORY_SUMMARY_VERSION } from "@/lib/ai/prompts/memory-summary";
import type { AgentRecord, NewAgentStateRecord, Repositories } from "@/lib/db/repositories";

import { OPINION, SIM_CLOCK } from "../constants";
import { isMockMode, stepResult, type EngineStep } from "../context";
import { must } from "../guards";
import { computeRoundMetrics } from "../metrics/round";
import { NARRATIVES_PROMPT_VERSION } from "../narratives";
import { runBaseVars } from "../rounds/events";
import { brandKeysOf, populationOf, toMetricsState } from "../rounds/load";
import { simLabel } from "../rounds/schedule";
import type { DispatchFence } from "./gates";
import { recomputeGroupStatusTx } from "./group-status";
import { loadRunScope, type RunScope } from "./scope";

/** runs.config.promptVersions, written at init (DM §9). */
export const RUN_PROMPT_VERSIONS = { agentTurn: AGENT_TURN_VERSION, memorySummary: MEMORY_SUMMARY_VERSION, narratives: NARRATIVES_PROMPT_VERSION } as const;

export function baselineState(runId: string, a: AgentRecord): NewAgentStateRecord {
  const b = a.baseline;
  return {
    runId, agentId: a.id, round: 0, awareness: b.awareness, sentiment: b.sentiment, intent: b.intent, confidence: b.confidence, stanceText: b.stanceText,
    aware: b.awareness >= OPINION.awareThreshold, shadowAwareness: b.awareness, shadowSentiment: b.sentiment, shadowIntent: b.intent, active: false, exposed: false,
    lastActiveRound: null, activeTurns: 0,
  };
}

async function writeBaseline(tx: Repositories, scope: RunScope, now: Date): Promise<void> {
  const [round0] = await tx.runRounds.listRange(scope.run.id, { from: 0, to: 0 });
  if (round0?.status === "settled") return; // a retried init: baseline, pending rounds and base world variables were written in the same transaction
  const states = scope.agents.map((a) => baselineState(scope.run.id, a));
  const metrics = computeRoundMetrics({
    round: 0, simStartMinute: SIM_CLOCK.firstRoundStartMinute, population: populationOf(scope), states: states.map(toMetricsState),
    posts: [], likesThisRound: 0, followsThisRound: 0, llmCallsThisRound: 0, brandKeys: brandKeysOf(scope), baseline: null,
  });
  await tx.agentStates.upsertMany(states);
  await tx.runRounds.insertPending(scope.run.id, [{ round: 0, simStartMinute: SIM_CLOCK.firstRoundStartMinute, hours: 0 }, ...scope.windows.map((w) => ({ round: w.round, simStartMinute: w.startMinute, hours: w.hours }))]);
  await tx.runRounds.update(scope.run.id, 0, { status: "running" });
  await tx.runRounds.update(scope.run.id, 0, { status: "settled", metrics, settledAt: now });
  await tx.runs.updateState(scope.run.id, { worldVars: runBaseVars(scope, await tx.runEvents.listByGroup(scope.group.id)) });
}

/** Step init: cancel gate, the run's seed copies, the baseline on first start (resume keeps settled rounds, FR-RUN-15), running, group status. */
export const initRunStep: EngineStep<{ runId: string } & DispatchFence, { stop: "cancelled" | "done" | null; startRound: number; rounds: number; dispatchCount: number }> = async (ctx, { runId, dispatchCount }) => {
  const run = must(await ctx.repos.runs.findById(runId), "Run");
  const superseded = dispatchCount !== undefined && run.dispatchCount !== dispatchCount; // the fence: another dispatch owns the run
  if (run.cancelRequested || run.status === "cancelled" || superseded) return stepResult({ stop: "cancelled", startRound: 0, rounds: run.totalRounds, dispatchCount: run.dispatchCount });
  if (run.status === "completed" || run.status === "completed_partial") return stepResult({ stop: "done", startRound: run.totalRounds + 1, rounds: run.totalRounds, dispatchCount: run.dispatchCount });
  const scope = await loadRunScope(ctx, runId);
  const now = ctx.clock.now();
  await ctx.repos.transaction(async (tx) => {
    await tx.posts.materializeSeeds(runId); // first write (T1.7 Part D ruling); a no-op on retry and resume
    if (run.currentRound === 0) await writeBaseline(tx, scope, now);
    await tx.runs.transition(runId, "running", { startedAt: run.startedAt ?? now, error: null, partialReason: null });
    await tx.runs.updateState(runId, { config: { ...run.config, promptVersions: { ...RUN_PROMPT_VERSIONS } } });
    await recomputeGroupStatusTx(tx, { runGroupId: run.runGroupId, now, isMock: isMockMode(ctx) });
  });
  const startRound = run.currentRound + 1;
  return stepResult({ stop: null, startRound, rounds: run.totalRounds, dispatchCount: run.dispatchCount }, [], {
    phase: "init", round: run.currentRound, totalRounds: run.totalRounds, simLabel: simLabel(scope.windows[startRound - 1]?.startMinute ?? SIM_CLOCK.firstRoundStartMinute),
    startedAt: (run.startedAt ?? now).toISOString(), message: run.currentRound === 0 ? "Starting" : `Resuming at round ${startRound}`,
  });
};
