// lib/engine/rounds/batch.ts
import { mockSeedKey } from "@/lib/ai/mock";
import { PROMPT_VERSION as TURN_VERSION } from "@/lib/ai/prompts/agent-turn";
import { buildMemorySummaryPrompt, PROMPT_VERSION as SUMMARY_VERSION } from "@/lib/ai/prompts/memory-summary";
import type { AgentRecord, AgentStateRecord, NewAgentStateRecord, NewFollowRecord, NewPostRecord, NewReactionRecord } from "@/lib/db/repositories";
import {
  AgentTurnLLMSchema, MemorySummaryLLMSchema, MemorySummarySchema, NormalizedAgentTurnSchema, normalizeAgentTurn, normalizeMemorySummary,
  type AgentTurn, type LlmCallStatus, type NormalizedAgentTurn,
} from "@/lib/engine/schemas";

import { callSettings, roundStepPrefix, stepNames } from "../calls";
import { ACTIVATION, MEMORY } from "../constants";
import { domainEvent, stepResult, type DomainEvent, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import { checkCostGate, isStopped, supersededInTx, type DispatchFence, type StopReason } from "../runs/gates";
import { loadRunScope, runRef, type RunScope } from "../runs/scope";
import { truncateWords } from "../text";
import { chunk } from "./activation";
import { applyTurn } from "./apply";
import { provisionalState } from "./events";
import { loadRoundHistory } from "./load";
import { refreshDue } from "./memory";
import { fallbackTurn, guardTurn } from "./turn";
import { batchData, buildTurnInput, type BatchData, type TurnInput } from "./turn-input";

type Member = { readonly agent: AgentRecord; readonly state: AgentStateRecord };
type Outcome = Member & { readonly input: TurnInput; readonly turn: AgentTurn; readonly status: LlmCallStatus; readonly dropped: NormalizedAgentTurn["dropped"] };
export type BatchSummary = { stop: StopReason | null; turns: number; fallbacks: number; summaries: number };

/**
 * Selected agents of round r in index order, in batches of ≤ 20 (ENGINE §7). Each member's turn starts from its round r − 1 row
 * carried forward (D12), never from the round-r row, so a retried batch applies the turn exactly once.
 */
export function batchMembers(scope: RunScope, states: readonly AgentStateRecord[], prevStates: ReadonlyMap<string, AgentStateRecord>): Member[][] {
  const active = states.filter((s) => s.active).map((row) => ({
    state: { ...row, ...provisionalState(must(prevStates.get(row.agentId), `Previous state of ${row.agentId}`), row.round, { active: true, exposed: row.exposed }) },
    agent: must(scope.agentById.get(row.agentId), "Agent"),
  }));
  return chunk(active.toSorted((a, b) => a.agent.index - b.agent.index), ACTIVATION.batchSize);
}

/** One agent_turn call: Phase 1's normaliser (rules 1–8), then the drift guard (rule 9); the fallback turn on failure (rule 10). */
async function runTurn(ctx: EngineContext, data: BatchData, m: Member, batch: number): Promise<Outcome> {
  const input = buildTurnInput(data, m.agent, m.state);
  const result = await ctx.ai.structured({
    ...callSettings(ctx.env, "agent_turn", data.scope.run.config.models.agent), signal: ctx.signal, purpose: "agent_turn", promptVersion: TURN_VERSION, llmSchema: AgentTurnLLMSchema, schema: NormalizedAgentTurnSchema,
    normalize: (raw) => normalizeAgentTurn(raw, input.turnCtx), fallback: () => ({ turn: fallbackTurn(input.prev), dropped: [] }),
    instructions: input.prompt.instructions, prompt: input.prompt.prompt, ref: runRef(data.scope.run), stepId: stepNames.roundBatch(data.round, batch),
    mockContext: input.prompt.mock, mockSeedKey: mockSeedKey(data.scope.run.seed, "agent_turn", data.round, m.agent.index),
  });
  const turn = result.status === "fallback" ? result.value.turn : guardTurn(result.value.turn, input.prev);
  return { ...m, input, turn, status: result.status, dropped: result.value.dropped };
}

const summariesWritten = (data: BatchData, agentId: string): number => (data.statesBefore.get(agentId) ?? []).filter((s) => s.memorySummary !== null).length;
const summaryDue = (data: BatchData, m: Member): boolean => refreshDue({ activeTurns: m.state.activeTurns + 1, summariesWritten: summariesWritten(data, m.agent.id) });

/** ENGINE §11 refresh: ≤ 5 per batch in agent-index order; the rest defer to the agent's next active turn. */
async function runSummaries(ctx: EngineContext, data: BatchData, outcomes: readonly Outcome[], batch: number): Promise<Map<string, string>> {
  const due = outcomes.filter((o) => summaryDue(data, o)).slice(0, MEMORY.maxRefreshesPerBatch);
  const values = await Promise.all(due.map(async (o) => {
    const notes = [...o.input.notes, ...(o.turn.memoryNote ? [o.turn.memoryNote] : [])].slice(-MEMORY.notesForSummary);
    const prompt = buildMemorySummaryPrompt({ blockA: o.input.blocks[0], blockB: o.input.blocks[1], previous: o.input.summary, notes, stanceText: o.turn.state.stanceText });
    const { value } = await ctx.ai.structured({
      ...callSettings(ctx.env, "memory_summary", data.scope.run.config.models.agent), signal: ctx.signal, purpose: "memory_summary", promptVersion: SUMMARY_VERSION, llmSchema: MemorySummaryLLMSchema, schema: MemorySummarySchema,
      normalize: normalizeMemorySummary, fallback: () => ({ summary: truncateWords(notes.join(" "), MEMORY.summaryWords) }),
      instructions: prompt.instructions, prompt: prompt.prompt, ref: runRef(data.scope.run), stepId: stepNames.roundBatch(data.round, batch),
      mockContext: prompt.mock, mockSeedKey: mockSeedKey(data.scope.run.seed, "memory_summary", data.round, o.agent.index),
    });
    return [o.agent.id, value.summary] as const;
  }));
  return new Map(values);
}

function stateRow(o: Outcome, round: number, summary: string | undefined): NewAgentStateRecord {
  const s = o.turn.state;
  return {
    ...o.state, active: true, evidence: s.evidence, llmAwareness: s.awareness, llmSentiment: s.sentiment, llmIntent: s.intent, stanceText: s.stanceText, confidence: s.confidence,
    innerThought: o.turn.innerThought, memoryNote: o.turn.memoryNote, turnStatus: o.status, activeTurns: o.state.activeTurns + 1, lastActiveRound: round, memorySummary: summary ?? null,
  };
}

function turnRows(data: BatchData, outcomes: readonly Outcome[], summaries: ReadonlyMap<string, string>) {
  const lastEvent = Math.max(-1, ...[...data.posts.values()].filter((p) => p.kind === "event" && p.round === data.round).map((p) => p.simMinute));
  const rows = outcomes.map((o) => applyTurn({
    runId: data.scope.run.id, worldId: data.scope.world.id, runSeed: data.scope.run.seed, round: data.round, window: data.window, lastEventMinute: lastEvent < 0 ? null : lastEvent,
    agent: { id: o.agent.id, index: o.agent.index, segmentId: o.agent.segmentId }, authorIntent: o.state.intent, turn: o.turn, targets: o.input.targets, competitors: data.scope.spec.competitors,
  }));
  return {
    posts: rows.flatMap((r): NewPostRecord[] => r.posts), reactions: rows.flatMap((r): NewReactionRecord[] => r.reactions), follows: rows.flatMap((r): NewFollowRecord[] => r.follows),
    states: outcomes.map((o) => stateRow(o, data.round, summaries.get(o.agent.id))),
  };
}

function turnEvents(outcomes: readonly Outcome[]): DomainEvent[] {
  return outcomes.flatMap((o) => [
    ...(o.dropped.length > 0 ? [domainEvent("info", "turn.actions_dropped", `Agent ${o.agent.index}: ${o.dropped.length} actions dropped`, { agentIndex: o.agent.index, dropped: o.dropped.map((d) => ({ type: d.type, reason: d.reason })) })] : []),
    ...(o.status === "fallback" ? [domainEvent("warn", "llm.fallback", `Agent ${o.agent.index} used the fallback turn`, { purpose: "agent_turn", agentIndex: o.agent.index, issues: [] })] : []),
  ]);
}

/** Batch inputs: the round history, this round's exposures and states, and the members' earlier states. */
async function loadBatch(ctx: EngineContext, scope: RunScope, round: number, batch: number) {
  const window = must(scope.windows[round - 1], `Round ${round}`);
  const [history, exposuresNow, states] = await Promise.all([loadRoundHistory(ctx, scope, round), ctx.repos.posts.listExposures(scope.run.id, { fromRound: round, toRound: round }), ctx.repos.agentStates.listByRound(scope.run.id, round)]);
  const batches = batchMembers(scope, states, history.prevStates);
  const members = batches[batch - 1] ?? [];
  const before = (await Promise.all(members.map((m) => ctx.repos.agentStates.historyOf(scope.run.id, m.agent.id)))).flat().filter((s) => s.round < round);
  return { batches, members, data: batchData({ scope, round, window, halfLifeHours: ctx.limits.feedHalfLifeHours, history, exposuresNow, statesBefore: before }) };
}

/** D14: the batch that meets the cap gives every remaining selected agent of the round the `none` turn without a call. */
async function stopAtCap(ctx: EngineContext, rest: readonly Member[]): Promise<void> {
  await ctx.repos.agentStates.upsertMany(rest.map((m) => ({ ...m.state, active: false, turnStatus: null })));
}

/** Step round-RR-batch-BB (ENGINE §9, §11, §12; ARCHITECTURE §7.4): gates → ≤ 20 turns (+ ≤ 5 summaries) → one transaction. */
export const roundBatchStep: EngineStep<{ runId: string; round: number; batch: number } & DispatchFence, BatchSummary> = async (ctx, { runId, round, batch, dispatchCount }) => {
  const scope = await loadRunScope(ctx, runId);
  if (isStopped(scope.run, dispatchCount)) return stepResult({ stop: "cancelled", turns: 0, fallbacks: 0, summaries: 0 });
  const { batches, members, data } = await loadBatch(ctx, scope, round, batch);
  const gate = await checkCostGate(ctx, scope.run, { turns: members.length, summaries: Math.min(members.filter((m) => summaryDue(data, m)).length, MEMORY.maxRefreshesPerBatch), narratives: 0 });
  if (gate.stop) {
    await stopAtCap(ctx, batches.slice(batch - 1).flat());
    return stepResult({ stop: gate.stop, turns: 0, fallbacks: 0, summaries: 0 }, [domainEvent("warn", "cost.cap_reached", "Cost cap reached: remaining turns of the round skipped", { costSoFarUsd: gate.costSoFarUsd, projectedBatchUsd: gate.projectedUsd, capUsd: gate.capUsd })]);
  }
  const outcomes = await Promise.all(members.map((m) => runTurn(ctx, data, m, batch)));
  const summaries = await runSummaries(ctx, data, outcomes, batch);
  const rows = turnRows(data, outcomes, summaries);
  const totals = await ctx.repos.llmCalls.sumByRef({ refType: "run", refId: runId, stepPrefix: roundStepPrefix(round) });
  const written = await ctx.repos.transaction(async (tx) => {
    if (await supersededInTx(tx, runId, dispatchCount)) return false; // a newer dispatch took the run during the calls
    await tx.runRounds.clearTurns(runId, round, members.map((m) => m.agent.id)); // a retry replaces, never adds
    await tx.posts.upsertMany(rows.posts);
    await tx.posts.upsertReactions(rows.reactions);
    await tx.agents.insertFollows(rows.follows);
    await tx.agentStates.upsertMany(rows.states);
    await tx.runRounds.update(runId, round, { completedBatches: batch, llmCalls: totals.calls, costUsd: Number(totals.costUsd.toFixed(6)) });
    return true;
  });
  if (!written) return stepResult({ stop: "cancelled", turns: 0, fallbacks: 0, summaries: 0 });
  const run = must(await ctx.repos.runs.findById(runId), "Run");
  const first = members[0]?.agent.index ?? 0;
  return stepResult({ stop: null, turns: outcomes.length, fallbacks: outcomes.filter((o) => o.status === "fallback").length, summaries: summaries.size }, turnEvents(outcomes), {
    phase: "turns", round, totalRounds: scope.run.totalRounds, batch, totalBatches: batches.length, activeAgents: batches.flat().length, llmCalls: run.llmCallCount, costSoFarUsd: run.costUsd,
    message: `Round ${round} of ${scope.run.totalRounds} · agents ${first}–${members.at(-1)?.agent.index ?? first}`,
  });
};
