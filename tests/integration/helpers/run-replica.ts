// tests/integration/helpers/run-replica.ts — the run-simulation job's step order (ARCHITECTURE §7.4) without a driver
import { stepNames } from "@/lib/engine/calls";
import type { EngineContext } from "@/lib/engine/context";
import { roundNarrativesStep } from "@/lib/engine/narratives";
import { roundBatchStep } from "@/lib/engine/rounds/batch";
import { roundEventsStep } from "@/lib/engine/rounds/events";
import { roundSettleStep } from "@/lib/engine/rounds/settle";
import type { StopReason } from "@/lib/engine/runs/gates";
import { finalizeRunStep } from "@/lib/engine/runs/finalize";
import { initRunStep } from "@/lib/engine/runs/init";

export type ReplicaTrace = { readonly steps: readonly string[]; readonly stop: StopReason | "done" | null };

/** Runs one replica step by step; `failBefore` throws before the named step (resume and retry tests). */
export async function runReplica(ctx: EngineContext, runId: string, options: { readonly failBefore?: string } = {}): Promise<ReplicaTrace> {
  const steps: string[] = [];
  const step = async <T>(name: string, fn: () => Promise<T>): Promise<T> => {
    if (name === options.failBefore) throw new Error(`injected failure before ${name}`);
    steps.push(name);
    return fn();
  };
  const init = await step(stepNames.init, () => initRunStep(ctx, { runId }));
  if (init.summary.stop) return { steps, stop: init.summary.stop };
  for (let r = init.summary.startRound; r <= init.summary.rounds; r++) {
    const events = await step(stepNames.roundEvents(r), () => roundEventsStep(ctx, { runId, round: r }));
    if (events.summary.stop) return { steps, stop: events.summary.stop };
    let stop: StopReason | null = null;
    for (let b = 1; b <= events.summary.batches && stop === null; b++) stop = (await step(stepNames.roundBatch(r, b), () => roundBatchStep(ctx, { runId, round: r, batch: b }))).summary.stop;
    if (stop === "cancelled" || stop === "step_budget") return { steps, stop };
    const batchStop = stop;
    const settle = await step(stepNames.roundSettle(r), () => roundSettleStep(ctx, { runId, round: r, batchStop }));
    stop = stop ?? settle.summary.stop;
    if (settle.summary.narrativesDue && stop === null) stop = (await step(stepNames.roundNarratives(r), () => roundNarrativesStep(ctx, { runId, round: r }))).summary.stop;
    if (stop !== null) return { steps, stop };
  }
  return { steps, stop: null };
}

/** Ledger-dependent fields: a resumed replica re-issues the interrupted round's calls, so its call counts and costs are honestly higher. */
const LEDGER_KEYS: ReadonlySet<string> = new Set(["llmCalls", "costUsd"]);
const VOLATILE_KEYS: ReadonlySet<string> = new Set(["id", "createdAt", "updatedAt"]);

/** Every row a replica writes, with ids replaced by indices (agents by index, posts by seq, events by ordinal) and ledger counts dropped. */
export async function runDigest(ctx: EngineContext, runId: string): Promise<unknown> {
  const run = await ctx.repos.runs.findById(runId);
  if (!run) throw new Error(`no run ${runId}`);
  const [agents, posts, reactions, follows, exposures, rounds, events, narratives] = await Promise.all([
    ctx.repos.agents.listByWorld(run.worldId), ctx.repos.posts.listInRounds({ worldId: run.worldId, runId, fromRound: 0, toRound: run.totalRounds }),
    ctx.repos.posts.listReactions(runId, { fromRound: 0, toRound: run.totalRounds }), ctx.repos.agents.listFollows(run.worldId, runId),
    ctx.repos.posts.listExposures(runId, { fromRound: 0, toRound: run.totalRounds }), ctx.repos.runRounds.listRange(runId),
    ctx.repos.runEvents.listByGroup(run.runGroupId), ctx.repos.narratives.listByRun(runId),
  ]);
  const states = (await Promise.all(rounds.map((r) => ctx.repos.agentStates.listByRound(runId, r.round)))).flat();
  const token = new Map<string, string>([
    [runId, "run"], [run.runGroupId, "group"], ...agents.map((a): [string, string] => [a.id, `agent#${a.index}`]),
    ...posts.map((p): [string, string] => [p.id, `post#${p.seq}`]), ...events.map((e): [string, string] => [e.id, `event#${e.ordinal}`]),
  ]);
  const scrub = (value: unknown): unknown => {
    if (typeof value === "string") return token.get(value) ?? value;
    if (Array.isArray(value)) return value.map(scrub);
    if (value instanceof Date) return value.toISOString();
    if (value !== null && typeof value === "object")
      return Object.fromEntries(Object.entries(value).filter(([k]) => !VOLATILE_KEYS.has(k) && !LEDGER_KEYS.has(k)).map(([k, v]) => [k, scrub(v)]));
    return value;
  };
  return scrub({
    run: { status: run.status, currentRound: run.currentRound, worldVars: run.worldVars, seed: run.seed },
    events, posts, reactions, follows: follows.filter((f) => f.runId === runId), exposures, rounds, states, narratives,
  });
}

/** runReplica followed by finalize unless the replica was cancelled (the job's last step). */
export async function completeReplica(ctx: EngineContext, runId: string, options: { readonly failBefore?: string } = {}): Promise<ReplicaTrace & { finalize: Awaited<ReturnType<typeof finalizeRunStep>>["summary"] | null }> {
  const trace = await runReplica(ctx, runId, options);
  if (trace.stop === "cancelled" || trace.stop === "done") return { ...trace, finalize: null };
  if (options.failBefore === stepNames.finalize) throw new Error("injected failure before finalize");
  return { ...trace, finalize: (await finalizeRunStep(ctx, { runId, stop: trace.stop })).summary };
}
