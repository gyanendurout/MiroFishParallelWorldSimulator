import type { ModelMessage } from "ai";
import type { z } from "zod";

import type { JobRefType, LlmCallStatus, LlmPurpose, LlmRole } from "@/lib/engine/schemas/enums";
import type { StructuredPurpose } from "@/lib/engine/schemas/llm";

/** One system block; `cache: true` adds an Anthropic cache breakpoint (ENGINE.md sections 0.2, 4.4). */
export interface SystemBlock {
  readonly text: string;
  readonly cache: boolean;
}

/** Owner of a call: becomes the llm_calls foreign keys (DATA_MODEL.md section 4.21). */
export interface CallRef {
  readonly scenarioId: string;
  readonly refType: JobRefType;
  readonly refId: string;
  readonly worldId?: string | null;
  readonly runId?: string | null;
  readonly reportId?: string | null;
  readonly interviewId?: string | null;
}

/** `llm_calls.error_code` values (DATA_MODEL.md section 4.21); `aborted` = the caller's signal fired. */
export const LLM_ERROR_CODES = [
  "schema_invalid",
  "rate_limited",
  "timeout",
  "refusal",
  "max_tokens",
  "provider_error",
  "aborted",
] as const;
export type LlmErrorCode = (typeof LLM_ERROR_CODES)[number];

/** One attempt, as reported to `onCall`; lib/ai/calls.ts turns it into an llm_calls row. */
export interface LlmCallRecord {
  readonly ref: CallRef;
  readonly stepId: string | null;
  readonly role: LlmRole;
  readonly purpose: LlmPurpose;
  readonly provider: string;
  readonly model: string;
  readonly promptVersion: string;
  readonly attempt: 1 | 2;
  readonly status: LlmCallStatus;
  readonly inputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number | null;
  readonly costUsd: number;
  readonly latencyMs: number;
  readonly finishReason: string | null;
  readonly errorCode: LlmErrorCode | null;
  /** Prompt and completion text only with LOG_PROMPTS=true (ARCHITECTURE.md section 10.8), else null. */
  readonly promptText: string | null;
  readonly completionText: string | null;
}
export type OnLlmCall = (record: LlmCallRecord) => Promise<void>;

/** Arguments of structuredCall (ENGINE.md section 0.2). */
export interface StructuredCallArgs<W, T> {
  readonly purpose: StructuredPurpose;
  /** Defaults to the purpose's role (lib/config/models.ts). */
  readonly role?: LlmRole;
  /** Run override (RunConfig.models); defaults to the role's model id. */
  readonly modelId?: string;
  readonly llmSchema: z.ZodType<W>;
  readonly schema: z.ZodType<T>;
  readonly normalize: (raw: W) => T;
  readonly instructions: readonly SystemBlock[];
  readonly prompt: string | readonly ModelMessage[];
  /** Required: a call without them fails a unit test (FR-COST-08). */
  readonly maxOutputTokens: number;
  /** Sent only to models that accept sampling parameters (lib/config/models.ts, ENGINE.md 0.4). */
  readonly temperature: number;
  readonly promptVersion: string;
  /** Consumed only by the mock provider (ENGINE.md section 19). */
  readonly mockContext: unknown;
  /** `pws:<seed>:mock:<purpose>:<round>:<index>`. */
  readonly mockSeedKey: string;
  /** Replaces invalid model output only; provider failures always throw (ENGINE.md 16.5). */
  readonly fallback?: () => T;
  readonly ref: CallRef;
  readonly stepId?: string;
  /** Aborting rethrows `signal.reason` untouched: no repair, no fallback (ENGINE.md 0.2). */
  readonly signal?: AbortSignal;
}

export interface StructuredCallResult<T> {
  readonly value: T;
  readonly status: "ok" | "repaired" | "fallback";
  readonly calls: readonly LlmCallRecord[];
}

/** The engine's view of the AI layer (ARCHITECTURE.md section 7.3: `EngineContext.ai`). */
export interface AiClient {
  readonly provider: string;
  structured<W, T>(args: StructuredCallArgs<W, T>): Promise<StructuredCallResult<T>>;
}

/** The llm_calls insert shape (structurally a NewLlmCall of lib/db, which lib/ai may not import). */
export interface LlmCallRow {
  readonly scenarioId: string;
  readonly refType: JobRefType;
  readonly refId: string;
  readonly worldId: string | null;
  readonly runId: string | null;
  readonly reportId: string | null;
  readonly interviewId: string | null;
  readonly stepId: string | null;
  readonly role: LlmRole;
  readonly purpose: LlmPurpose;
  readonly provider: string;
  readonly model: string;
  readonly promptVersion: string;
  readonly attempt: number;
  readonly status: LlmCallStatus;
  readonly inputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number | null;
  readonly costUsd: number;
  readonly latencyMs: number;
  readonly finishReason: string | null;
  readonly errorCode: string | null;
  readonly promptText: string | null;
  readonly completionText: string | null;
}
