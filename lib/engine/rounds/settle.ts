// lib/engine/rounds/settle.ts
import type { AgentRecord, AgentStateRecord, NewAgentStateRecord, PostRecord, RoundRecord } from "@/lib/db/repositories";
import type { RoundMetrics } from "@/lib/engine/schemas";

import { OPINION } from "../constants";
import { stepResult, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import { computeRoundMetrics } from "../metrics/round";
import { isStopped, narrativeRounds, stepsPlanned, supersededInTx, type DispatchFence, type StopReason } from "../runs/gates";
import { loadRunScope, type RunScope } from "../runs/scope";
import { countEngagement, forumHotScores, recountScope } from "./apply";
import { engagementOf, type EngagementCounts } from "./feed";
import { brandKeysOf, countable, countsThrough, loadRoundHistory, populationOf, toMetricsPost, toMetricsState } from "./load";
import { intentSignal, isAware, updateAwareness, updateOpinion, type ExposedSignal } from "./opinion";
import { simLabel, type RoundWindow } from "./schedule";
import { authorWeight, ZERO_COUNTS } from "./view";

export type CapStop = Extract<StopReason, "cost_cap" | "group_cost_cap">;

export type SettleInput = {
  readonly agent: AgentRecord; readonly state: AgentStateRecord; readonly authors: ReadonlyMap<string, AgentRecord>;
  /** Engagement as of the end of round r − 1 (ENGINE §10 order). */
  readonly counts: ReadonlyMap<string, EngagementCounts>;
  /** Exposed items of round r (feed posts, thread roots, shown replies), own posts excluded. */
  readonly items: readonly PostRecord[]; readonly subjectItems: number;
};

function signals(input: SettleInput, prevIntent: number): { sentiment: ExposedSignal[]; intent: ExposedSignal[] } {
  const rows = input.items.map((p) => {
    const author = p.authorAgentId === null ? undefined : input.authors.get(p.authorAgentId);
    const weight = { authorWeight: authorWeight(author), engagement: engagementOf(input.counts.get(p.id) ?? ZERO_COUNTS) };
    const authorIntent = author !== undefined && author.actorRole === null ? p.authorIntent : null;
    return { sentiment: { signal: p.sentiment, ...weight }, intent: { signal: intentSignal({ authorIntent, postSentiment: p.sentiment, prevIntent }), ...weight } };
  });
  return { sentiment: rows.map((r) => r.sentiment), intent: rows.map((r) => r.intent) };
}

/** ENGINE §10.1–§10.4 for one agent: blended state, FJ values and the numeric-only shadow. */
export function settleState(input: SettleInput): NewAgentStateRecord {
  const { agent, state } = input;
  const lambda = agent.attributes.stubbornness;
  const active = state.active && state.turnStatus !== null;
  const now = signals(input, state.intent);
  const shadow = signals(input, state.shadowIntent);
  const s = updateOpinion({ prev: state.sentiment, baseline: agent.baseline.sentiment, lambda, epsilon: OPINION.epsilonSentiment, exposed: now.sentiment, scale: "sentiment", active, llm: state.llmSentiment });
  const i = updateOpinion({ prev: state.intent, baseline: agent.baseline.intent, lambda, epsilon: OPINION.epsilonIntent, exposed: now.intent, scale: "intent", active, llm: state.llmIntent });
  const awareness = updateAwareness({ prev: state.awareness, subjectItems: input.subjectItems, active, llm: state.llmAwareness });
  return {
    ...state, awareness, sentiment: s.next, intent: i.next, aware: isAware(awareness), fjSentiment: s.fj, fjIntent: i.fj,
    shadowAwareness: updateAwareness({ prev: state.shadowAwareness, subjectItems: input.subjectItems, active: false, llm: null }),
    shadowSentiment: updateOpinion({ prev: state.shadowSentiment, baseline: agent.baseline.sentiment, lambda, epsilon: OPINION.epsilonSentiment, exposed: shadow.sentiment, scale: "sentiment", active: false, llm: null }).next,
    shadowIntent: updateOpinion({ prev: state.shadowIntent, baseline: agent.baseline.intent, lambda, epsilon: OPINION.epsilonIntent, exposed: shadow.intent, scale: "intent", active: false, llm: null }).next,
  };
}

async function settleInputs(ctx: EngineContext, scope: RunScope, round: number) {
  const runId = scope.run.id;
  const [history, states, exposuresNow, reactionsNow, follows, rounds] = await Promise.all([
    loadRoundHistory(ctx, scope, round), ctx.repos.agentStates.listByRound(runId, round), ctx.repos.posts.listExposures(runId, { fromRound: round, toRound: round }),
    ctx.repos.posts.listReactions(runId, { fromRound: round, toRound: round }), ctx.repos.agents.listFollows(scope.world.id, runId), ctx.repos.runRounds.listRange(runId),
  ]);
  return { history, states, exposuresNow, reactionsNow, followsNow: follows.filter((f) => f.runId === runId && f.round === round).length, rounds };
}
type SettleData = Awaited<ReturnType<typeof settleInputs>>;

/** The opinion fields settle updates, taken from round r − 1 (never the round-r row), so a retried settle applies §10 once. */
function fromPrevious(state: AgentStateRecord, prevStates: ReadonlyMap<string, AgentStateRecord>): AgentStateRecord {
  const prev = must(prevStates.get(state.agentId), `Previous state of ${state.agentId}`);
  return {
    ...state, awareness: prev.awareness, sentiment: prev.sentiment, intent: prev.intent, aware: prev.aware,
    shadowAwareness: prev.shadowAwareness, shadowSentiment: prev.shadowSentiment, shadowIntent: prev.shadowIntent,
  };
}

/** §10 opinion update per agent, on engagement as of round r − 1. */
function settleStates(scope: RunScope, d: SettleData, round: number): NewAgentStateRecord[] {
  const posts = new Map([...d.history.seedPosts, ...d.history.runPosts].map((p) => [p.id, p]));
  const exposureOf = new Map(d.exposuresNow.map((e) => [e.agentId, e]));
  const countsPrev = countsThrough(d.history, round - 1);
  return d.states.map((state) => {
    const e = exposureOf.get(state.agentId);
    const items = [...(e?.postIds ?? []), ...(e?.threadIds ?? []), ...(e?.seenReplyIds ?? [])].flatMap((id) => posts.get(id) ?? []).filter((p) => p.authorAgentId !== state.agentId);
    return settleState({ agent: must(scope.agentById.get(state.agentId), "Agent"), state: fromPrevious(state, d.history.prevStates), authors: scope.agentById, counts: countsPrev, items, subjectItems: e?.subjectItemCount ?? 0 });
  });
}

/** §12.3 recount scope and Forum hot scores, and §13 metrics, from this run's rows through round r. */
function settleOutputs(scope: RunScope, d: SettleData, round: number, window: RoundWindow, finals: readonly NewAgentStateRecord[]): { ids: string[]; hot: { id: string; hotScore: number }[]; metrics: RoundMetrics } {
  const all = [...d.history.seedPosts, ...d.history.runPosts].map(countable);
  const reactions = [...d.history.reactions, ...d.reactionsNow];
  const countsNow = countEngagement({ posts: all, reactions, throughRound: round });
  const ids = recountScope({ posts: all, reactions, round, nowMinute: window.endMinute });
  const metrics = computeRoundMetrics({
    round, simStartMinute: window.startMinute, population: populationOf(scope), states: finals.map(toMetricsState),
    posts: d.history.runPosts.map((p) => toMetricsPost(p, engagementOf(countsNow.get(p.id) ?? ZERO_COUNTS))), likesThisRound: d.reactionsNow.length, followsThisRound: d.followsNow,
    llmCallsThisRound: d.rounds.find((r) => r.round === round)?.llmCalls ?? 0, brandKeys: brandKeysOf(scope), baseline: d.rounds.find((r) => r.round === 0)?.metrics ?? null,
  });
  return { ids, hot: forumHotScores({ posts: all, counts: countsNow, ids }), metrics };
}

/** ENGINE §16.5: planned steps with this run's batch counts so far and the cap estimate for the rest (a round reset and not yet re-run counts 0 batches; harmless against the guard). */
function plannedSteps(scope: RunScope, rounds: readonly RoundRecord[], round: number): number {
  const batches = scope.windows.map((w) => (w.round <= round ? (rounds.find((r) => r.round === w.round)?.plannedBatches ?? 0) : Math.ceil(scope.run.config.maxActivePerRound / 20)));
  return stepsPlanned({ batchesPerRound: batches, narrativeSteps: narrativeRounds(scope.run.totalRounds, scope.run.config.narrativeEvery).length });
}

/**
 * Step round-RR-settle (ENGINE §10 → §12.3 → §13): opinions, counters, metrics; current_round when no narratives are due (D13).
 * `batchStop` is a cost-cap stop returned by this round's batch: the round still settles and completes (current_round = r),
 * the narratives are skipped, and the stop is surfaced again so the job ends the replica `completed_partial` (ENGINE §16.4).
 */
export const roundSettleStep: EngineStep<{ runId: string; round: number; batchStop?: CapStop | null } & DispatchFence, { stop: StopReason | null; narrativesDue: boolean }> = async (ctx, { runId, round, batchStop = null, dispatchCount }) => {
  const scope = await loadRunScope(ctx, runId);
  if (isStopped(scope.run, dispatchCount)) return stepResult({ stop: "cancelled", narrativesDue: false });
  const window = must(scope.windows[round - 1], `Round ${round}`);
  const d = await settleInputs(ctx, scope, round);
  const finals = settleStates(scope, d, round);
  const out = settleOutputs(scope, d, round, window, finals);
  const planned = plannedSteps(scope, d.rounds, round);
  const stop: StopReason | null = batchStop ?? (planned > ctx.limits.stepGuardLimit ? "step_budget" : null);
  const narrativesDue = stop === null && narrativeRounds(scope.run.totalRounds, scope.run.config.narrativeEvery).includes(round);
  const written = await ctx.repos.transaction(async (tx) => {
    if (await supersededInTx(tx, runId, dispatchCount)) return false;
    await tx.agentStates.upsertMany(finals);
    await tx.posts.recountCounters(runId, out.ids);
    await tx.posts.setHotScores(runId, out.hot);
    await tx.runRounds.update(runId, round, { status: "settled", metrics: out.metrics, settledAt: ctx.clock.now() });
    if (!narrativesDue) await tx.runs.update(runId, { currentRound: round });
    return true;
  });
  if (!written) return stepResult({ stop: "cancelled", narrativesDue: false });
  return stepResult({ stop, narrativesDue }, [], { phase: "settle", round, totalRounds: scope.run.totalRounds, stepsPlanned: planned, simLabel: simLabel(window.endMinute), message: `Round ${round} of ${scope.run.totalRounds} settled` });
};
