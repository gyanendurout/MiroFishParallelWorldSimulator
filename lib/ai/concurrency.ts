import { ENV_TUNABLES } from "@/lib/config/limits";

/**
 * Adaptive limiter for the model calls of one step (ENGINE.md section 16.5): starts at 4 (or the
 * limit, if lower), doubles after 10 s without a rate limit up to the limit, halves on 429/529
 * (minimum 1, at most once per 10 s). Created per step or per run, never as a module singleton
 * (ARCHITECTURE.md section 5).
 */
export const LIMITER_START = 4;
export const LIMITER_RAMP_MS = 10_000;
/** The AI_CONCURRENCY maximum: no step runs more model calls at once. */
export const HARD_CONCURRENCY_MAX = ENV_TUNABLES.AI_CONCURRENCY.max;

export interface Limiter {
  /** Runs `task` in a free slot; rejects with `signal.reason` if the signal aborts before one frees. */
  run<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T>;
  /** Call on every 429 or 529 answer, the final unretried one included. */
  onRateLimited(): void;
  readonly current: number;
}

interface WaitQueue {
  /** Resolves when a slot is handed over; rejects with the reason if `signal` aborts first. */
  wait(signal?: AbortSignal): Promise<void>;
  /** Hands a slot to the oldest waiter; false when nobody waits. */
  grantNext(): boolean;
}

function createWaitQueue(): WaitQueue {
  const waiting: (() => void)[] = [];
  return {
    wait: (signal) =>
      new Promise<void>((resolve, reject) => {
        const onAbort = (): void => {
          const index = waiting.indexOf(grant);
          if (index !== -1) waiting.splice(index, 1);
          reject(signal?.reason);
        };
        const grant = (): void => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        };
        waiting.push(grant);
        signal?.addEventListener("abort", onAbort, { once: true });
      }),
    grantNext: () => {
      const next = waiting.shift();
      next?.();
      return next !== undefined;
    },
  };
}

export interface LimiterOptions {
  readonly limit: number;
  /** Clock for the ramp interval; defaults to performance.now. */
  readonly now?: () => number;
}

export function createLimiter(options: LimiterOptions): Limiter {
  const now = options.now ?? (() => performance.now());
  const limit = Math.max(1, Math.min(options.limit, HARD_CONCURRENCY_MAX));
  const queue = createWaitQueue();
  let current = Math.min(LIMITER_START, limit);
  let calmSince = now();
  let lastHalvedAt = Number.NEGATIVE_INFINITY;
  let active = 0;

  const release = (): void => {
    active -= 1;
    if (now() - calmSince >= LIMITER_RAMP_MS && current < limit) {
      current = Math.min(limit, current * 2);
      calmSince = now();
    }
    while (active < current && queue.grantNext()) active += 1;
  };

  const acquire = async (signal?: AbortSignal): Promise<void> => {
    signal?.throwIfAborted();
    if (active < current) {
      active += 1;
      return;
    }
    await queue.wait(signal);
  };

  return {
    async run<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
      await acquire(signal);
      try {
        return await task();
      } finally {
        release();
      }
    },
    onRateLimited(): void {
      const at = now();
      calmSince = at;
      if (at - lastHalvedAt < LIMITER_RAMP_MS) return;
      current = Math.max(1, Math.floor(current / 2));
      lastHalvedAt = at;
    },
    get current() {
      return current;
    },
  };
}
