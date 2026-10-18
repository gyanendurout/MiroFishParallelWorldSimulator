import {
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
  generateText,
  type LanguageModelUsage,
  type ModelMessage,
} from "ai";
import { ZodError } from "zod";

import type { Env } from "@/lib/config/env";
import { STEP_BUDGET_S } from "@/lib/config/limits";
import { PURPOSE_SETTINGS, acceptsSampling } from "@/lib/config/models";
import { NormalizationError } from "@/lib/engine/schemas/normalize";
import { InternalError, UpstreamAiError, type UpstreamAiReason } from "@/lib/utils/errors";
import { createLogger } from "@/lib/utils/logger";
import { createRng } from "@/lib/utils/rng";

import { createLimiter, type Limiter } from "./concurrency";
import { costOf, priceFor, type TokenPrice } from "./cost";
import { mockGenerate } from "./mock";
import {
  createModelResolver,
  providerOptionsFor,
  toSystemMessages,
  type ModelResolver,
} from "./provider";
import { abortableSleep, classifyError, withRetries, type RetryOptions } from "./retry";
import type {
  AiClient,
  LlmCallRecord,
  LlmErrorCode,
  OnLlmCall,
  StructuredCallArgs,
  StructuredCallResult,
} from "./types";

export type AiWarningCode =
  "llm.backoff" | "llm.schema_repair" | "llm.fallback" | "llm.unknown_price";
export interface AiClientDeps {
  readonly env: Env;
  readonly onCall: OnLlmCall;
  readonly models?: ModelResolver;
  readonly limiter?: Limiter;
  /** Must reject with `signal.reason` when the signal aborts; defaults to abortableSleep. */
  readonly sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Backoff jitter only. */
  readonly random?: () => number;
  /** Wall clock in ms (latency, HTTP-date `retry-after`, the call budget); defaults to Date.now. */
  readonly now?: () => number;
  /** Longest one attempt may spend calling and waiting (ENGINE.md section 16.5); default 120 s. */
  readonly callBudgetMs?: number;
  /** Warnings the engine turns into job events (API.md section 5.2). */
  readonly onWarning?: (code: AiWarningCode, data: Record<string, unknown>) => void;
}
/** structuredCall's dependencies: the step's limiter is required (createAiClient supplies one). */
export interface StructuredCallDeps extends AiClientDeps {
  readonly limiter: Limiter;
  /** Cached system prefixes this client has sent (mock cache accounting). */
  readonly seenPrefixes?: Set<string>;
  /** Models this client has warned about (`llm.unknown_price` once per client and model). */
  readonly unknownPrices?: Set<string>;
}
interface CallContext {
  readonly env: Env;
  readonly onCall: OnLlmCall;
  readonly models: ModelResolver;
  readonly limiter: Limiter;
  readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  readonly random: () => number;
  readonly now: () => number;
  readonly callBudgetMs: number;
  readonly onWarning: (code: AiWarningCode, data: Record<string, unknown>) => void;
  readonly seenPrefixes: Set<string>;
  readonly unknownPrices: Set<string>;
}

type AttemptRecord = Omit<LlmCallRecord, "status">;
type Attempt<T> =
  | { readonly kind: "ok"; readonly value: T; readonly record: AttemptRecord }
  | {
      readonly kind: "invalid";
      readonly issues: readonly string[];
      readonly text: string | null;
      readonly record: AttemptRecord;
    }
  | { readonly kind: "provider_error"; readonly error: unknown; readonly record: AttemptRecord };
type InvalidAttempt = Extract<Attempt<unknown>, { readonly kind: "invalid" }>;

/** The repair call's inputs (ENGINE.md section 0.2). */
interface RepairPlan {
  readonly issues: readonly string[];
  readonly text: string | null;
  readonly maxOutputTokens: number;
}
/** What one model attempt sends. */
interface CallPlan {
  readonly modelId: string;
  readonly messages: ModelMessage[] | null;
  readonly maxOutputTokens: number;
}
/** The parts of a generateText result the ledger and validation read. */
interface ModelReply<W> {
  readonly output: W;
  readonly text: string;
  readonly usage: LanguageModelUsage;
  readonly finishReason: string;
}

const log = createLogger("ai.structured");
const MS_PER_SECOND = 1_000;
const DEFAULT_CALL_BUDGET_MS = STEP_BUDGET_S * MS_PER_SECOND;
const REPAIR_TEMPERATURE_MAX = 0.3;
/** After a length stop the repair may use this multiple of the tokens, up to this multiple of the purpose's budget. */
const MAX_TOKENS_GROWTH = 2;
const REPAIR_ECHO_MAX_CHARS = 4_000;
const MAX_ISSUES = 5;
const ISSUE_MAX_CHARS = 300;
const CHARS_PER_TOKEN = 4;

const tokens = (chars: number): number => Math.ceil(chars / CHARS_PER_TOKEN);
const roleOf = <W, T>(args: StructuredCallArgs<W, T>) =>
  args.role ?? PURPOSE_SETTINGS[args.purpose].role;

function promptText<W, T>(
  args: StructuredCallArgs<W, T>,
  messages: readonly ModelMessage[] | null,
): string {
  const system = args.instructions.map((b) => b.text).join("\n\n");
  const body = messages
    ? JSON.stringify(messages)
    : typeof args.prompt === "string"
      ? args.prompt
      : JSON.stringify(args.prompt);
  return `${system}\n\n${body}`;
}

function issuesOf(error: unknown): string[] | null {
  if (error instanceof NormalizationError) return [...error.issues];
  if (error instanceof ZodError)
    return error.issues
      .slice(0, MAX_ISSUES)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
  if (NoObjectGeneratedError.isInstance(error))
    return [
      error.cause instanceof Error
        ? error.cause.message.slice(0, ISSUE_MAX_CHARS)
        : "the reply was not valid JSON",
    ];
  if (NoOutputGeneratedError.isInstance(error))
    return ["the reply was empty or stopped before any JSON"];
  return null;
}

/** `max_tokens` after a length stop, `refusal` after a content filter, else `schema_invalid`. */
function codeForFinish(finishReason: string | null | undefined): LlmErrorCode {
  if (finishReason === "length") return "max_tokens";
  if (finishReason === "content-filter") return "refusal";
  return "schema_invalid";
}

function baseRecord<W, T>(
  args: StructuredCallArgs<W, T>,
  extra: Pick<LlmCallRecord, "provider" | "model" | "attempt">,
) {
  return {
    ref: args.ref,
    stepId: args.stepId ?? null,
    role: roleOf(args),
    purpose: args.purpose,
    promptVersion: args.promptVersion,
    ...extra,
  };
}

function usageRecord(usage: LanguageModelUsage | undefined) {
  const cacheRead = usage?.inputTokenDetails?.cacheReadTokens ?? 0;
  const cacheWrite = usage?.inputTokenDetails?.cacheWriteTokens ?? 0;
  const uncached =
    usage?.inputTokenDetails?.noCacheTokens ??
    Math.max(0, (usage?.inputTokens ?? 0) - cacheRead - cacheWrite);
  return {
    inputTokens: uncached,
    cacheReadTokens: cacheRead,
    cacheWriteTokens: cacheWrite,
    outputTokens: usage?.outputTokens ?? 0,
    reasoningTokens: usage?.outputTokenDetails?.reasoningTokens ?? null,
  };
}

/** The model's price; an unknown model warns once per client and model (ENGINE.md section 16.2). */
function priceOf(ctx: CallContext, modelId: string): TokenPrice {
  const priced = priceFor(modelId, ctx.env.AI_MODEL_PRICES_JSON);
  if (!priced.known && !ctx.unknownPrices.has(modelId)) {
    ctx.unknownPrices.add(modelId);
    ctx.onWarning("llm.unknown_price", { model: modelId });
  }
  return priced.price;
}

/** The mock reply. A context that does not match contexts.ts is a programming error: no ledger row. */
function generateMock<W, T>(args: StructuredCallArgs<W, T>): unknown {
  try {
    return mockGenerate(args.purpose, args.mockContext, createRng(args.mockSeedKey));
  } catch (cause) {
    throw new InternalError(`mock context for ${args.purpose} does not match contexts.ts`, {
      cause,
    });
  }
}

/** Mock path (ENGINE.md section 19): no client, 0 ms, cost 0, synthetic but deterministic usage. */
function mockAttempt<W, T>(
  args: StructuredCallArgs<W, T>,
  ctx: CallContext,
  attempt: 1 | 2,
): Attempt<T> {
  const raw = generateMock(args);
  const cached = args.instructions
    .filter((b) => b.cache)
    .map((b) => b.text)
    .join("\n\n");
  const hit = cached !== "" && ctx.seenPrefixes.has(cached);
  if (cached !== "") ctx.seenPrefixes.add(cached);
  const text = JSON.stringify(raw);
  const prompt = promptText(args, null);
  const record: AttemptRecord = {
    ...baseRecord(args, { provider: "mock", model: "mock", attempt }),
    inputTokens: tokens(prompt.length - cached.length),
    cacheReadTokens: hit ? tokens(cached.length) : 0,
    cacheWriteTokens: hit ? 0 : tokens(cached.length),
    outputTokens: tokens(text.length),
    reasoningTokens: null,
    costUsd: 0,
    latencyMs: 0,
    finishReason: "stop",
    errorCode: null,
    promptText: ctx.env.LOG_PROMPTS ? prompt : null,
    completionText: ctx.env.LOG_PROMPTS ? text : null,
  };
  try {
    const value = args.schema.parse(args.normalize(args.llmSchema.parse(raw)));
    return { kind: "ok", value, record };
  } catch (error) {
    const issues = issuesOf(error) ?? ["invalid mock output"];
    return { kind: "invalid", issues, text, record: { ...record, errorCode: "schema_invalid" } };
  }
}

function repairMessages<W, T>(
  args: StructuredCallArgs<W, T>,
  previous: string | null,
  issues: readonly string[],
): ModelMessage[] {
  const base: ModelMessage[] =
    typeof args.prompt === "string" ? [{ role: "user", content: args.prompt }] : [...args.prompt];
  const echo: ModelMessage[] = previous
    ? [{ role: "assistant", content: previous.slice(0, REPAIR_ECHO_MAX_CHARS) }]
    : [];
  const note = `Your previous reply did not match the required format: ${issues.slice(0, MAX_ISSUES).join("; ")}. Reply again with JSON only.`;
  return [...base, ...echo, { role: "user", content: note }];
}

type Finish = (
  usage: LanguageModelUsage | undefined,
  text: string | null,
  finishReason: string | null,
  errorCode: LlmErrorCode | null,
) => AttemptRecord;

/** Builds the attempt's ledger record once usage is known; latency counts from `started`. */
function recordBuilder<W, T>(
  args: StructuredCallArgs<W, T>,
  ctx: CallContext,
  plan: CallPlan,
  started: number,
): Finish {
  const header = baseRecord(args, {
    provider: ctx.models.provider,
    model: plan.modelId,
    attempt: plan.messages ? 2 : 1,
  });
  const price = priceOf(ctx, plan.modelId);
  return (usage, text, finishReason, errorCode) => {
    const counted = usageRecord(usage);
    return {
      ...header,
      ...counted,
      costUsd: costOf(counted, price),
      latencyMs: Math.round(ctx.now() - started),
      finishReason,
      errorCode,
      promptText: ctx.env.LOG_PROMPTS ? promptText(args, plan.messages) : null,
      completionText: ctx.env.LOG_PROMPTS ? text : null,
    };
  };
}

/** Errors thrown by generateText: unparsable output is repairable, everything else is a provider error. */
function failedAttempt<T>(error: unknown, finish: Finish, ctx: CallContext): Attempt<T> {
  if (NoObjectGeneratedError.isInstance(error)) {
    const text = error.text ?? null;
    const finishReason = error.finishReason ?? null;
    return {
      kind: "invalid",
      issues: issuesOf(error) ?? ["the reply was not valid JSON"],
      text,
      record: finish(error.usage, text, finishReason, codeForFinish(finishReason)),
    };
  }
  const code = classifyError(error, ctx.now).code;
  return { kind: "provider_error", error, record: finish(undefined, null, null, code) };
}

/** Normalise and strictly validate a reply; a reply without output takes its code from the finish reason. */
function validated<W, T>(
  args: StructuredCallArgs<W, T>,
  reply: ModelReply<W>,
  finish: Finish,
): Attempt<T> {
  try {
    const value = args.schema.parse(args.normalize(reply.output));
    return { kind: "ok", value, record: finish(reply.usage, reply.text, reply.finishReason, null) };
  } catch (error) {
    const code = NoOutputGeneratedError.isInstance(error)
      ? codeForFinish(reply.finishReason)
      : "schema_invalid";
    return {
      kind: "invalid",
      issues: issuesOf(error) ?? ["invalid output"],
      text: reply.text,
      record: finish(reply.usage, reply.text, reply.finishReason, code),
    };
  }
}

/** Temperature only for models that take sampling parameters; the repair runs at most at 0.3. */
function samplingOf<W, T>(
  args: StructuredCallArgs<W, T>,
  plan: CallPlan,
): { readonly temperature?: number } {
  if (!acceptsSampling(plan.modelId)) return {};
  const repairing = plan.messages !== null;
  return {
    temperature: repairing ? Math.min(args.temperature, REPAIR_TEMPERATURE_MAX) : args.temperature,
  };
}

async function callModel<W, T>(args: StructuredCallArgs<W, T>, ctx: CallContext, plan: CallPlan) {
  const signals = [
    AbortSignal.timeout(ctx.env.AI_CALL_TIMEOUT_MS),
    ...(args.signal ? [args.signal] : []),
  ];
  return generateText({
    model: ctx.models.languageModel(plan.modelId),
    instructions: toSystemMessages(args.instructions, ctx.models.provider),
    ...(plan.messages
      ? { messages: plan.messages }
      : typeof args.prompt === "string"
        ? { prompt: args.prompt }
        : { messages: [...args.prompt] }),
    output: Output.object({ schema: args.llmSchema }),
    maxOutputTokens: plan.maxOutputTokens,
    ...samplingOf(args, plan),
    providerOptions: providerOptionsFor(ctx.models.provider, args.purpose, plan.modelId),
    abortSignal: AbortSignal.any(signals),
    maxRetries: 0,
  });
}

function retryOptions<W, T>(
  args: StructuredCallArgs<W, T>,
  ctx: CallContext,
  startedAt: number,
): RetryOptions {
  return {
    maxRetries: ctx.env.AI_MAX_RETRIES,
    sleep: ctx.sleep,
    random: ctx.random,
    now: ctx.now,
    deadline: startedAt + ctx.callBudgetMs,
    signal: args.signal,
    onRateLimited: () => ctx.limiter.onRateLimited(),
    onBackoff: (info) => ctx.onWarning("llm.backoff", { ...info }),
  };
}

/** One attempt inside a limiter slot: the latency clock and the call budget start here. */
async function timedAttempt<W, T>(
  args: StructuredCallArgs<W, T>,
  ctx: CallContext,
  plan: CallPlan,
): Promise<Attempt<T>> {
  const started = ctx.now();
  const finish = recordBuilder(args, ctx, plan, started);
  let reply: ModelReply<W>;
  try {
    reply = await withRetries(() => callModel(args, ctx, plan), retryOptions(args, ctx, started));
  } catch (error) {
    return failedAttempt(error, finish, ctx);
  }
  return validated(args, reply, finish);
}

async function modelAttempt<W, T>(
  args: StructuredCallArgs<W, T>,
  ctx: CallContext,
  repair: RepairPlan | null,
): Promise<Attempt<T>> {
  const plan: CallPlan = {
    modelId: ctx.models.modelId(roleOf(args), args.modelId),
    messages: repair ? repairMessages(args, repair.text, repair.issues) : null,
    maxOutputTokens: repair?.maxOutputTokens ?? args.maxOutputTokens,
  };
  try {
    return await ctx.limiter.run(() => timedAttempt(args, ctx, plan), args.signal);
  } catch (error) {
    // timedAttempt never throws: the limiter rejected, because the signal aborted while waiting.
    return failedAttempt(error, recordBuilder(args, ctx, plan, ctx.now()), ctx);
  }
}

const run = <W, T>(
  args: StructuredCallArgs<W, T>,
  ctx: CallContext,
  repair: RepairPlan | null,
): Promise<Attempt<T>> =>
  ctx.models.provider === "mock"
    ? Promise.resolve(mockAttempt(args, ctx, repair ? 2 : 1))
    : modelAttempt(args, ctx, repair);

/** The repair keeps the token budget, or doubles it after a length stop up to twice the purpose's. */
function repairPlan<W, T>(args: StructuredCallArgs<W, T>, first: InvalidAttempt): RepairPlan {
  const ceiling = MAX_TOKENS_GROWTH * PURPOSE_SETTINGS[args.purpose].maxOutputTokens;
  const grown = Math.max(
    args.maxOutputTokens,
    Math.min(MAX_TOKENS_GROWTH * args.maxOutputTokens, ceiling),
  );
  return {
    issues: first.issues,
    text: first.text,
    maxOutputTokens: first.record.errorCode === "max_tokens" ? grown : args.maxOutputTokens,
  };
}

function assertCallLimits<W, T>(args: StructuredCallArgs<W, T>): void {
  if (!(args.maxOutputTokens > 0) || !Number.isFinite(args.temperature)) {
    throw new InternalError(
      `structuredCall(${args.purpose}) needs an explicit maxOutputTokens and temperature`,
    );
  }
}

/**
 * ENGINE.md section 0.2: call -> normalise -> strict parse; one repair call on invalid output; then
 * the purpose's fallback, or UpstreamAiError `output_invalid`. Provider failures never repair or fall
 * back: they throw UpstreamAiError `provider_unavailable` (retries spent) or `provider_error`
 * (rejected request). An aborted signal rethrows its reason untouched. Every attempt is reported to
 * `onCall` once the outcome is known (status = the call's final outcome, errorCode = that attempt's).
 */
export async function structuredCall<W, T>(
  args: StructuredCallArgs<W, T>,
  deps: StructuredCallDeps,
): Promise<StructuredCallResult<T>> {
  assertCallLimits(args);
  args.signal?.throwIfAborted();
  const ctx = contextFor(deps);
  const first = await run(args, ctx, null);
  if (first.kind === "ok") return finishCall(ctx, [first], "ok", first.value);
  if (args.signal?.aborted) return abortCall(ctx, args.signal, [first]);
  if (first.kind === "provider_error") return failCall(args, ctx, [first], first);
  ctx.onWarning("llm.schema_repair", { purpose: args.purpose, issues: first.issues });
  const second = await run(args, ctx, repairPlan(args, first));
  const attempts = [first, second];
  if (second.kind === "ok") return finishCall(ctx, attempts, "repaired", second.value);
  if (args.signal?.aborted) return abortCall(ctx, args.signal, attempts);
  if (second.kind === "invalid" && args.fallback) {
    ctx.onWarning("llm.fallback", { purpose: args.purpose, issues: second.issues });
    return finishCall(ctx, attempts, "fallback", args.fallback());
  }
  return failCall(args, ctx, attempts, second);
}

/**
 * Writes the ledger rows in attempt order. A failed write is logged and the call goes on: the
 * provider has been paid, and the answer (or the original error) is what the caller needs.
 */
async function recordAll(ctx: CallContext, records: readonly LlmCallRecord[]): Promise<void> {
  for (const record of records) {
    try {
      await ctx.onCall(record);
    } catch (error) {
      const { purpose, attempt, status } = record;
      log.error("llm_call.record_failed", { purpose, attempt, status, error });
    }
  }
}

async function finishCall<T>(
  ctx: CallContext,
  attempts: readonly Attempt<unknown>[],
  status: "ok" | "repaired" | "fallback",
  value: T,
): Promise<StructuredCallResult<T>> {
  const calls = attempts.map((a) => ({ ...a.record, status }));
  await recordAll(ctx, calls);
  return { value, status, calls };
}

/** Records the attempts as failed (an interrupted one as `aborted`) and rethrows the signal's reason. */
async function abortCall(
  ctx: CallContext,
  signal: AbortSignal,
  attempts: readonly Attempt<unknown>[],
): Promise<never> {
  await recordAll(
    ctx,
    attempts.map((a) => ({
      ...a.record,
      status: "failed" as const,
      errorCode: a.kind === "provider_error" ? ("aborted" as const) : a.record.errorCode,
    })),
  );
  throw signal.reason;
}

type CallFailure = Exclude<UpstreamAiReason, "provider_not_configured">;
const PROVIDER_FAILURE_MESSAGES: Readonly<Record<Exclude<CallFailure, "output_invalid">, string>> =
  {
    provider_unavailable: "The AI provider is unavailable right now. Try again shortly.",
    provider_error: "The AI provider rejected the request.",
  };

/** Records the attempts as failed and throws the UpstreamAiError for the final failure. */
async function failCall<W, T>(
  args: StructuredCallArgs<W, T>,
  ctx: CallContext,
  attempts: readonly Attempt<unknown>[],
  failure: Attempt<unknown>,
): Promise<never> {
  await recordAll(
    ctx,
    attempts.map((a) => ({ ...a.record, status: "failed" as const })),
  );
  const info = failure.kind === "provider_error" ? classifyError(failure.error, ctx.now) : null;
  const reason: CallFailure =
    info === null ? "output_invalid" : info.retryable ? "provider_unavailable" : "provider_error";
  const retryAfter =
    info === null || info.retryAfterMs === null ? {} : { retryAfterMs: info.retryAfterMs };
  throw new UpstreamAiError(
    reason === "output_invalid"
      ? `The model could not produce a valid ${args.purpose} result.`
      : PROVIDER_FAILURE_MESSAGES[reason],
    { provider: ctx.models.provider, reason, ...retryAfter },
    { cause: failure.kind === "provider_error" ? failure.error : undefined },
  );
}

function contextFor(deps: StructuredCallDeps): CallContext {
  return {
    env: deps.env,
    onCall: deps.onCall,
    models: deps.models ?? createModelResolver(deps.env),
    limiter: deps.limiter,
    sleep: deps.sleep ?? abortableSleep,
    random: deps.random ?? Math.random,
    now: deps.now ?? Date.now,
    callBudgetMs: deps.callBudgetMs ?? DEFAULT_CALL_BUDGET_MS,
    onWarning: deps.onWarning ?? (() => undefined),
    seenPrefixes: deps.seenPrefixes ?? new Set(),
    unknownPrices: deps.unknownPrices ?? new Set(),
  };
}

/** One client per step or per request: it owns that step's limiter, mock cache and price warnings. */
export function createAiClient(deps: AiClientDeps): AiClient {
  const now = deps.now ?? Date.now;
  const models = deps.models ?? createModelResolver(deps.env);
  const shared: StructuredCallDeps = {
    ...deps,
    now,
    models,
    limiter: deps.limiter ?? createLimiter({ limit: deps.env.AI_CONCURRENCY, now }),
    seenPrefixes: new Set<string>(),
    unknownPrices: new Set<string>(),
  };
  return {
    provider: models.provider,
    structured: (args) => structuredCall(args, shared),
  };
}
