// lib/engine/context.ts
import { createLlmCallRecorder, type LlmCallSink } from "@/lib/ai/calls";
import { createAiClient } from "@/lib/ai/structured";
import type { AiClient, StructuredCallArgs } from "@/lib/ai/types";
import { getEnv, type Env } from "@/lib/config/env";
import { STEP_GUARD_LIMIT } from "@/lib/config/limits";
import type { Database } from "@/lib/db/client";
import { createRepositories, type Repositories } from "@/lib/db/repositories";
import type { JobLevel } from "@/lib/engine/schemas";
import { systemClock, type Clock } from "@/lib/utils/clock";
import type { Json } from "@/lib/utils/json";
import { createLogger, type Logger } from "@/lib/utils/logger";

/** Runtime limits the engine reads, derived from getEnv() (cross-lane addendum: no plain limit constants). */
export type EngineLimits = {
  readonly maxAgents: number;
  readonly maxRounds: number;
  readonly maxReplicas: number;
  readonly maxReplicaCostUsd: number;
  readonly maxRunGroupCostUsd: number;
  readonly maxConcurrentRuns: number;
  readonly aiConcurrency: number;
  readonly maxSeedChars: number;
  readonly maxSeeds: number;
  readonly maxEntities: number;
  readonly chunkTokens: number;
  readonly chunkOverlapTokens: number;
  readonly defaultMaxActivePerRound: number;
  /** Recency half-life of the Feed score (ENGINE §8.2, env FEED_HALF_LIFE_HOURS). */
  readonly feedHalfLifeHours: number;
  /** Code-only ceiling on planned steps per replica (ENGINE §16.5, API §6.3; lib/config/limits). */
  readonly stepGuardLimit: number;
};

export function engineLimits(env: Env): EngineLimits {
  return {
    maxAgents: env.MAX_AGENTS,
    maxRounds: env.MAX_ROUNDS,
    maxReplicas: env.MAX_REPLICAS,
    maxReplicaCostUsd: env.MAX_REPLICA_COST_USD,
    maxRunGroupCostUsd: env.MAX_RUN_GROUP_COST_USD,
    maxConcurrentRuns: env.MAX_CONCURRENT_RUNS,
    aiConcurrency: env.AI_CONCURRENCY,
    maxSeedChars: env.MAX_SEED_CHARS,
    maxSeeds: env.MAX_SEEDS,
    maxEntities: env.MAX_ENTITIES,
    chunkTokens: env.CHUNK_TOKENS,
    chunkOverlapTokens: env.CHUNK_OVERLAP_TOKENS,
    defaultMaxActivePerRound: env.DEFAULT_MAX_ACTIVE_PER_ROUND,
    feedHalfLifeHours: env.FEED_HALF_LIFE_HOURS,
    stepGuardLimit: STEP_GUARD_LIMIT,
  };
}

/** The JSON value type shared with lib/jobs/driver.ts (ARCHITECTURE §7.2). */
export type { Json };

/** ARCHITECTURE §7.3, plus `env` (models, temperatures and LOG_PROMPTS are read from it). */
export interface EngineContext {
  readonly repos: Repositories;
  /** One Phase 1 client per job execution (it owns the step's limiter and mock cache accounting). */
  readonly ai: AiClient;
  readonly clock: Clock;
  readonly log: Logger;
  readonly limits: EngineLimits;
  readonly env: Env;
  /**
   * The step deadline (Lane A re-review): every structured call passes it. A job step builds its context with
   * AbortSignal.any([AbortSignal.timeout(step budget), its controller]) and aborts on its first failure; never aborted elsewhere.
   */
  readonly signal: AbortSignal;
}

/** A user-visible fact the job handler appends to job_events (API §5.2 codes). */
export type DomainEvent = {
  readonly level: JobLevel;
  readonly code: string;
  readonly message: string;
  readonly data: { [key: string]: Json };
};
/** What every engine step returns (plan decision D3). `summary` is the only part that crosses the step boundary. */
export type StepResult<S extends Json = Json> = {
  readonly summary: S;
  readonly events: readonly DomainEvent[];
  readonly progress: { [key: string]: Json } | null;
};
export type EngineStep<I, S extends Json = Json> = (
  ctx: EngineContext,
  input: I,
) => Promise<StepResult<S>>;

export function domainEvent(
  level: JobLevel,
  code: string,
  message: string,
  data: { [key: string]: Json } = {},
): DomainEvent {
  return { level, code, message, data };
}
export function stepResult<S extends Json>(
  summary: S,
  events: readonly DomainEvent[] = [],
  progress: { [key: string]: Json } | null = null,
): StepResult<S> {
  return { summary, events, progress };
}

/**
 * D49 (Lane A note 3): costs come from the ledger, never from call results. Each attempt row and its run's (and group's)
 * or world's cost commit together, so runs.cost_usd = Σ llm_calls (DATA_MODEL §4.21) even when a call ends in UpstreamAiError.
 * Scenario, report and interview totals are read back with llmCalls.sumByRef. Never call ctx.ai inside a transaction.
 */
export function ledgerSink(repos: Repositories): LlmCallSink {
  return {
    insert: (rows) =>
      repos.transaction(async (tx) => {
        await tx.llmCalls.insertMany(rows);
        for (const row of rows) {
          if (row.runId !== null) {
            await tx.runs.addCost(row.runId, { costUsd: row.costUsd, llmCalls: 1 });
            await tx.runGroups.addRunCost(row.runId, row.costUsd);
          } else if (row.refType === "world" && row.worldId !== null)
            await tx.worlds.addCost(row.worldId, row.costUsd);
        }
      }),
  };
}

/**
 * The step deadline reaches every structured call (G1 review): a call site that omits `signal` gets the step's,
 * and its own signal is combined with the step's rather than replacing it, so no call can outlive its step.
 */
export function withStepSignal(ai: AiClient, signal: AbortSignal): AiClient {
  const signalFor = (own: AbortSignal | undefined): AbortSignal =>
    own === undefined || own === signal ? signal : AbortSignal.any([signal, own]);
  return {
    provider: ai.provider,
    structured: <W, T>(args: StructuredCallArgs<W, T>) =>
      ai.structured({ ...args, signal: signalFor(args.signal) }),
  };
}

/** One Phase 1 client per context (Lane A note 1: its limiter and mock cache span the step); warnings go to the engine log. */
export function engineAiClient(env: Env, repos: Repositories, log: Logger): AiClient {
  const onCall = createLlmCallRecorder(ledgerSink(repos), { logPrompts: env.LOG_PROMPTS });
  return createAiClient({ env, onCall, onWarning: (code, data) => log.warn(code, data) });
}

export function buildEngineContext(options: {
  readonly db: Database;
  readonly env?: Env;
  readonly clock?: Clock;
  readonly log?: Logger;
  readonly ai?: AiClient;
  readonly signal?: AbortSignal;
}): EngineContext {
  const env = options.env ?? getEnv();
  const repos = createRepositories(options.db);
  const log = options.log ?? createLogger("engine");
  const signal = options.signal ?? new AbortController().signal;
  return {
    repos,
    ai: withStepSignal(options.ai ?? engineAiClient(env, repos, log), signal),
    clock: options.clock ?? systemClock,
    log,
    limits: engineLimits(env),
    env,
    signal,
  };
}

/** Mock mode is the provider, not a flag (ARCHITECTURE §9). */
export const isMockMode = (ctx: EngineContext): boolean => ctx.ai.provider === "mock";
