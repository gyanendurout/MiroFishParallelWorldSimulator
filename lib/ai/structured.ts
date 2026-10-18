import {
  NoObjectGeneratedError,
  Output,
  generateText,
  type LanguageModelUsage,
  type ModelMessage,
} from "ai";
import { ZodError } from "zod";

import type { Env } from "@/lib/config/env";
import { PURPOSE_SETTINGS } from "@/lib/config/models";
import { NormalizationError } from "@/lib/engine/schemas/normalize";
import { UpstreamAiError } from "@/lib/utils/errors";
import { createRng } from "@/lib/utils/rng";

import { createLimiter, type Limiter } from "./concurrency";
import { costOf, priceFor } from "./cost";
import { mockGenerate } from "./mock";
import {
  createModelResolver,
  providerOptionsFor,
  toSystemMessages,
  type ModelResolver,
} from "./provider";
import { classifyError, withRetries, type BackoffInfo } from "./retry";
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
  readonly sleep?: (ms: number) => Promise<void>;
  /** Backoff jitter only. */
  readonly random?: () => number;
  readonly now?: () => number;
  /** Warnings the engine turns into job events (API.md section 5.2). */
  readonly onWarning?: (code: AiWarningCode, data: Record<string, unknown>) => void;
}
interface CallContext extends Required<Omit<AiClientDeps, "onCall">> {
  readonly seenPrefixes: Set<string>;
}

type Attempt<T> =
  | { readonly kind: "ok"; readonly value: T; readonly record: Omit<LlmCallRecord, "status"> }
  | {
      readonly kind: "invalid";
      readonly issues: readonly string[];
      readonly text: string | null;
      readonly record: Omit<LlmCallRecord, "status">;
    }
  | {
      readonly kind: "provider_error";
      readonly error: unknown;
      readonly record: Omit<LlmCallRecord, "status">;
    };

const tokens = (chars: number): number => Math.ceil(chars / 4);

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
    return error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
  if (NoObjectGeneratedError.isInstance(error))
    return [
      error.cause instanceof Error
        ? error.cause.message.slice(0, 300)
        : "the reply was not valid JSON",
    ];
  return null;
}

function codeOf(error: unknown): LlmErrorCode {
  if (NoObjectGeneratedError.isInstance(error)) {
    if (error.finishReason === "length") return "max_tokens";
    if (error.finishReason === "content-filter") return "refusal";
  }
  return "schema_invalid";
}

function baseRecord<W, T>(
  args: StructuredCallArgs<W, T>,
  extra: Pick<LlmCallRecord, "provider" | "model" | "attempt">,
) {
  return {
    ref: args.ref,
    stepId: args.stepId ?? null,
    role: args.role ?? PURPOSE_SETTINGS[args.purpose].role,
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

/** Mock path (ENGINE.md section 19): no client, 0 ms, cost 0, synthetic but deterministic usage. */
function mockAttempt<W, T>(
  args: StructuredCallArgs<W, T>,
  ctx: CallContext,
  attempt: 1 | 2,
): Attempt<T> {
  const raw = mockGenerate(args.purpose, args.mockContext, createRng(args.mockSeedKey));
  const cached = args.instructions
    .filter((b) => b.cache)
    .map((b) => b.text)
    .join("\n\n");
  const hit = cached !== "" && ctx.seenPrefixes.has(cached);
  if (cached !== "") ctx.seenPrefixes.add(cached);
  const text = JSON.stringify(raw);
  const prompt = promptText(args, null);
  const record = {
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
    promptText: prompt,
    completionText: text,
  };
  try {
    return {
      kind: "ok",
      value: args.schema.parse(args.normalize(args.llmSchema.parse(raw))),
      record,
    };
  } catch (error) {
    return {
      kind: "invalid",
      issues: issuesOf(error) ?? ["invalid mock output"],
      text,
      record: { ...record, errorCode: "schema_invalid" },
    };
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
    ? [{ role: "assistant", content: previous.slice(0, 4_000) }]
    : [];
  const note = `Your previous reply did not match the required format: ${issues.slice(0, 5).join("; ")}. Reply again with JSON only.`;
  return [...base, ...echo, { role: "user", content: note }];
}

type Finish = (
  usage: LanguageModelUsage | undefined,
  text: string | null,
  finishReason: string | null,
  errorCode: LlmErrorCode | null,
) => Omit<LlmCallRecord, "status">;

/** Builds the attempt's ledger record once usage is known (cost from the price table). */
function recordBuilder<W, T>(
  args: StructuredCallArgs<W, T>,
  ctx: CallContext,
  modelId: string,
  messages: readonly ModelMessage[] | null,
): Finish {
  const started = ctx.now();
  const header = baseRecord(args, {
    provider: ctx.models.provider,
    model: modelId,
    attempt: messages ? 2 : 1,
  });
  const priced = priceFor(modelId, ctx.env.AI_MODEL_PRICES_JSON);
  if (!priced.known) ctx.onWarning("llm.unknown_price", { model: modelId });
  return (usage, text, finishReason, errorCode) => {
    const counted = usageRecord(usage);
    return {
      ...header,
      ...counted,
      costUsd: costOf(counted, priced.price),
      latencyMs: Math.round(ctx.now() - started),
      finishReason,
      errorCode,
      promptText: promptText(args, messages),
      completionText: text,
    };
  };
}

/** Errors thrown by generateText: invalid JSON is repairable, everything else is a provider error. */
function failedAttempt<T>(error: unknown, finish: Finish): Attempt<T> {
  const issues = issuesOf(error);
  if (issues && NoObjectGeneratedError.isInstance(error)) {
    const text = error.text ?? null;
    return {
      kind: "invalid",
      issues,
      text,
      record: finish(error.usage, text, error.finishReason ?? null, codeOf(error)),
    };
  }
  return {
    kind: "provider_error",
    error,
    record: finish(undefined, null, null, classifyError(error).code),
  };
}

async function modelAttempt<W, T>(
  args: StructuredCallArgs<W, T>,
  ctx: CallContext,
  repair: { readonly issues: readonly string[]; readonly text: string | null } | null,
): Promise<Attempt<T>> {
  const modelId = ctx.models.modelId(
    args.role ?? PURPOSE_SETTINGS[args.purpose].role,
    args.modelId,
  );
  const messages = repair ? repairMessages(args, repair.text, repair.issues) : null;
  const finish = recordBuilder(args, ctx, modelId, messages);
  let result: Awaited<ReturnType<typeof callModel<W, T>>>;
  try {
    result = await ctx.limiter.run(() =>
      withRetries(() => callModel(args, ctx, modelId, messages), retryOptions(ctx)),
    );
  } catch (error) {
    return failedAttempt(error, finish);
  }
  try {
    const value = args.schema.parse(args.normalize(result.output));
    return {
      kind: "ok",
      value,
      record: finish(result.usage, result.text, result.finishReason, null),
    };
  } catch (error) {
    const issues = issuesOf(error) ?? ["invalid output"];
    return {
      kind: "invalid",
      issues,
      text: result.text,
      record: finish(result.usage, result.text, result.finishReason, "schema_invalid"),
    };
  }
}

async function callModel<W, T>(
  args: StructuredCallArgs<W, T>,
  ctx: CallContext,
  modelId: string,
  messages: ModelMessage[] | null,
) {
  const temperature = messages ? Math.min(args.temperature, 0.3) : args.temperature;
  const signals = [
    AbortSignal.timeout(ctx.env.AI_CALL_TIMEOUT_MS),
    ...(args.signal ? [args.signal] : []),
  ];
  return generateText({
    model: ctx.models.languageModel(modelId),
    instructions: toSystemMessages(args.instructions, ctx.models.provider),
    ...(messages
      ? { messages }
      : typeof args.prompt === "string"
        ? { prompt: args.prompt }
        : { messages: [...args.prompt] }),
    output: Output.object({ schema: args.llmSchema }),
    maxOutputTokens: args.maxOutputTokens,
    temperature,
    providerOptions: providerOptionsFor(ctx.models.provider, args.purpose, modelId),
    abortSignal: AbortSignal.any(signals),
    maxRetries: 0,
  });
}

function retryOptions(ctx: CallContext) {
  return {
    maxRetries: ctx.env.AI_MAX_RETRIES,
    sleep: ctx.sleep,
    random: ctx.random,
    onBackoff: (info: BackoffInfo, error: { rateLimited: boolean }) => {
      if (error.rateLimited) ctx.limiter.onRateLimited();
      ctx.onWarning("llm.backoff", { ...info });
    },
  };
}

const run = <W, T>(
  args: StructuredCallArgs<W, T>,
  ctx: CallContext,
  repair: { issues: readonly string[]; text: string | null } | null,
) =>
  ctx.models.provider === "mock"
    ? Promise.resolve(mockAttempt(args, ctx, repair ? 2 : 1))
    : modelAttempt(args, ctx, repair);

function assertCallLimits<W, T>(args: StructuredCallArgs<W, T>): void {
  if (!(args.maxOutputTokens > 0) || !Number.isFinite(args.temperature)) {
    throw new Error(
      `structuredCall(${args.purpose}) needs an explicit maxOutputTokens and temperature`,
    );
  }
}

/**
 * ENGINE.md section 0.2: call -> normalise -> strict parse; one repair call on invalid output; then
 * the purpose's fallback, or UpstreamAiError (no separate LLM error class, coordinator decision). Every attempt is reported to `onCall` (status = the call's
 * final outcome, errorCode = what went wrong in that attempt).
 */
export async function structuredCall<W, T>(
  args: StructuredCallArgs<W, T>,
  deps: AiClientDeps & { readonly seenPrefixes?: Set<string> },
): Promise<StructuredCallResult<T>> {
  assertCallLimits(args);
  const ctx = contextFor(deps);
  const first = await run(args, ctx, null);
  const second =
    first.kind === "invalid"
      ? await run(args, ctx, { issues: first.issues, text: first.text })
      : null;
  if (first.kind === "invalid")
    ctx.onWarning("llm.schema_repair", { purpose: args.purpose, issues: first.issues });
  const done = first.kind === "ok" ? first : second?.kind === "ok" ? second : null;
  const attempts = [first, ...(second ? [second] : [])];
  if (done) {
    const status = done === first ? "ok" : "repaired";
    return finishCall(deps.onCall, attempts, status, done.value);
  }
  const failure = second ?? first;
  if (args.fallback) {
    ctx.onWarning("llm.fallback", {
      purpose: args.purpose,
      issues: failure.kind === "invalid" ? failure.issues : [],
    });
    return finishCall(deps.onCall, attempts, "fallback", args.fallback());
  }
  await Promise.all(attempts.map((a) => deps.onCall({ ...a.record, status: "failed" })));
  // Retries exhausted (429, 5xx, timeout) = unavailable (503); a rejected request (4xx) = provider_error (502).
  const reason =
    failure.kind !== "provider_error"
      ? "output_invalid"
      : classifyError(failure.error).retryable
        ? "provider_unavailable"
        : "provider_error";
  // Both attempts failed and the purpose has no fallback (ENGINE.md section 0.2).
  throw new UpstreamAiError(
    `The model could not produce a valid ${args.purpose} result.`,
    { provider: ctx.models.provider, reason },
    { cause: failure.kind === "provider_error" ? failure.error : undefined },
  );
}

async function finishCall<T>(
  onCall: OnLlmCall,
  attempts: readonly Attempt<unknown>[],
  status: "ok" | "repaired" | "fallback",
  value: T,
): Promise<StructuredCallResult<T>> {
  const calls = attempts.map((a) => ({ ...a.record, status }));
  for (const call of calls) await onCall(call);
  return { value, status, calls };
}

function contextFor(deps: AiClientDeps & { readonly seenPrefixes?: Set<string> }): CallContext {
  return {
    env: deps.env,
    models: deps.models ?? createModelResolver(deps.env),
    limiter: deps.limiter ?? createLimiter({ limit: deps.env.AI_CONCURRENCY }),
    sleep: deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    random: deps.random ?? Math.random,
    now: deps.now ?? (() => performance.now()),
    onWarning: deps.onWarning ?? (() => undefined),
    seenPrefixes: deps.seenPrefixes ?? new Set(),
  };
}

/** One client per step or per request: it owns that step's limiter and mock cache accounting. */
export function createAiClient(deps: AiClientDeps): AiClient {
  const shared = {
    ...deps,
    models: deps.models ?? createModelResolver(deps.env),
    limiter: deps.limiter ?? createLimiter({ limit: deps.env.AI_CONCURRENCY }),
    seenPrefixes: new Set<string>(),
  };
  return {
    provider: shared.models.provider,
    structured: (args) => structuredCall(args, shared),
  };
}
