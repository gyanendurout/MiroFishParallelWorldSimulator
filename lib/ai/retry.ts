import { APICallError } from "ai";

import type { LlmErrorCode } from "./types";

/**
 * Per-call retries (ENGINE.md section 16.5): up to AI_MAX_RETRIES on 429, 529, 5xx and timeouts,
 * waiting `retry-after` when present, else min(30 s, 1 s * 2^attempt) * (0.5 + jitter). Jitter is
 * timing only and never part of the simulation's randomness.
 */
export interface RetryClass {
  readonly retryable: boolean;
  readonly rateLimited: boolean;
  readonly status: number | null;
  readonly retryAfterMs: number | null;
  readonly code: LlmErrorCode;
}

export interface BackoffInfo {
  readonly attempt: number;
  readonly retryAfterMs: number;
  readonly status: number | null;
}

export interface RetryOptions {
  readonly maxRetries: number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly random: () => number;
  readonly onBackoff: (info: BackoffInfo, error: RetryClass) => void;
}

function retryAfterMs(headers: Record<string, string> | undefined): number | null {
  const raw = headers?.["retry-after"];
  if (raw === undefined) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(raw);
  return Number.isNaN(at) ? null : Math.max(0, at - Date.now());
}

export function classifyError(error: unknown): RetryClass {
  if (APICallError.isInstance(error)) {
    const status = error.statusCode ?? null;
    const rateLimited = status === 429 || status === 529;
    const retryable = rateLimited || (status !== null && status >= 500) || error.isRetryable;
    const code = rateLimited ? "rate_limited" : "provider_error";
    return {
      retryable,
      rateLimited,
      status,
      retryAfterMs: retryAfterMs(error.responseHeaders),
      code,
    };
  }
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return {
      retryable: true,
      rateLimited: false,
      status: null,
      retryAfterMs: null,
      code: "timeout",
    };
  }
  return {
    retryable: false,
    rateLimited: false,
    status: null,
    retryAfterMs: null,
    code: "provider_error",
  };
}

export const MAX_BACKOFF_MS = 30_000;

export function backoffMs(attempt: number, random: () => number): number {
  return Math.min(MAX_BACKOFF_MS, 1_000 * 2 ** attempt) * (0.5 + random());
}

export async function withRetries<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      const info = classifyError(error);
      if (!info.retryable || attempt >= options.maxRetries) throw error;
      const wait = info.retryAfterMs ?? backoffMs(attempt, options.random);
      options.onBackoff({ attempt: attempt + 1, retryAfterMs: wait, status: info.status }, info);
      await options.sleep(wait);
    }
  }
}
