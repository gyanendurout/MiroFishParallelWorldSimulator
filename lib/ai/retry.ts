import { APICallError } from "ai";

import type { LlmErrorCode } from "./types";

/**
 * Per-call retries (ENGINE.md section 16.5): up to AI_MAX_RETRIES on 408, 429, 529, 5xx, timeouts
 * and network failures; any other 4xx is a rejected request and final. The wait is the provider's
 * `retry-after-ms` / `retry-after` when present, else min(30 s, 1 s * 2^attempt * (0.5 + jitter)); a
 * wait longer than 30 s or than the call's remaining budget ends the retries. Jitter is timing only
 * and never part of the simulation's randomness.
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
  /** Should reject with `signal.reason` when the signal aborts (see abortableSleep). */
  readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  readonly random: () => number;
  /** Wall clock in ms: HTTP-date `retry-after` values and the deadline are read against it. */
  readonly now: () => number;
  /** When the call's budget ends, on `now`'s clock: a wait must finish before it. */
  readonly deadline: number;
  readonly signal?: AbortSignal;
  /** Every 429/529, the final unretried one included. */
  readonly onRateLimited: () => void;
  readonly onBackoff: (info: BackoffInfo) => void;
}

export const MAX_BACKOFF_MS = 30_000;
const BASE_BACKOFF_MS = 1_000;
const JITTER_FLOOR = 0.5;
const MS_PER_SECOND = 1_000;
const REQUEST_TIMEOUT = 408;
const FIRST_SERVER_ERROR = 500;
const RATE_LIMIT_STATUSES: ReadonlySet<number> = new Set([429, 529]);
const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([REQUEST_TIMEOUT, 429, 529]);

const FINAL: RetryClass = {
  retryable: false,
  rateLimited: false,
  status: null,
  retryAfterMs: null,
  code: "provider_error",
};

const present = (raw: string | undefined): string | null => {
  const value = raw?.trim();
  return value ? value : null;
};

/** The provider's requested wait: `retry-after-ms`, else `retry-after` (seconds, or an HTTP date read against `nowMs`). */
export function retryAfterMs(
  headers: Readonly<Record<string, string>> | undefined,
  nowMs: number,
): number | null {
  const ms = Number(present(headers?.["retry-after-ms"]) ?? Number.NaN);
  if (Number.isFinite(ms)) return Math.max(0, ms);
  const raw = present(headers?.["retry-after"]);
  if (raw === null) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * MS_PER_SECOND);
  const at = Date.parse(raw);
  return Number.isNaN(at) ? null : Math.max(0, at - nowMs);
}

function classifyApiError(error: APICallError, now: () => number): RetryClass {
  const status = error.statusCode ?? null;
  const rateLimited = status !== null && RATE_LIMIT_STATUSES.has(status);
  const retryable =
    status === null
      ? error.isRetryable
      : RETRYABLE_STATUSES.has(status) || status >= FIRST_SERVER_ERROR;
  return {
    retryable,
    rateLimited,
    status,
    retryAfterMs: retryAfterMs(error.responseHeaders, now()),
    code: rateLimited ? "rate_limited" : status === REQUEST_TIMEOUT ? "timeout" : "provider_error",
  };
}

/** Retryable statuses are explicit: the SDK's own `isRetryable` only decides when there is no status. */
export function classifyError(error: unknown, now: () => number): RetryClass {
  if (APICallError.isInstance(error)) return classifyApiError(error, now);
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return { ...FINAL, retryable: true, code: "timeout" };
  }
  return FINAL;
}

export function backoffMs(attempt: number, random: () => number): number {
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** attempt * (JITTER_FLOOR + random()));
}

/** Waits before the next try, or rethrows `error` when the call must not be retried. */
async function waitBeforeRetry(
  error: unknown,
  attempt: number,
  options: RetryOptions,
): Promise<void> {
  if (options.signal?.aborted) throw error;
  const info = classifyError(error, options.now);
  if (info.rateLimited) options.onRateLimited();
  if (!info.retryable || attempt >= options.maxRetries) throw error;
  const wait = info.retryAfterMs ?? backoffMs(attempt, options.random);
  if (wait > Math.min(MAX_BACKOFF_MS, options.deadline - options.now())) throw error;
  options.onBackoff({ attempt: attempt + 1, retryAfterMs: wait, status: info.status });
  await options.sleep(wait, options.signal);
  options.signal?.throwIfAborted();
}

export async function withRetries<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      await waitBeforeRetry(error, attempt, options);
    }
  }
}

/** Resolves after `ms`, or rejects with `signal.reason` as soon as the signal aborts. */
export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(signal.reason);
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
