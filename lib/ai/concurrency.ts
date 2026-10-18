/**
 * Adaptive limiter for the model calls of one step (ENGINE.md section 16.5): starts at 4 (or the
 * limit, if lower), doubles after 10 s without a rate limit up to the limit, halves on 429/529
 * (minimum 1). Created per step or per run, never as a module singleton (ARCHITECTURE.md section 5).
 */
export const LIMITER_START = 4;
export const LIMITER_RAMP_MS = 10_000;
export const HARD_CONCURRENCY_MAX = 16;

export interface Limiter {
  run<T>(task: () => Promise<T>): Promise<T>;
  /** Call when a provider answered 429 or 529. */
  onRateLimited(): void;
  readonly current: number;
}

export function createLimiter(options: {
  readonly limit: number;
  readonly now?: () => number;
}): Limiter {
  const now = options.now ?? (() => performance.now());
  const limit = Math.max(1, Math.min(options.limit, HARD_CONCURRENCY_MAX));
  let current = Math.min(LIMITER_START, limit);
  let calmSince = now();
  let active = 0;
  const waiting: Array<() => void> = [];

  const release = (): void => {
    active -= 1;
    if (now() - calmSince >= LIMITER_RAMP_MS && current < limit) {
      current = Math.min(limit, current * 2);
      calmSince = now();
    }
    while (active < current && waiting.length > 0) {
      active += 1;
      waiting.shift()?.();
    }
  };

  const acquire = async (): Promise<void> => {
    if (active < current) {
      active += 1;
      return;
    }
    await new Promise<void>((resolve) => waiting.push(resolve));
  };

  return {
    async run<T>(task: () => Promise<T>): Promise<T> {
      await acquire();
      try {
        return await task();
      } finally {
        release();
      }
    },
    onRateLimited(): void {
      current = Math.max(1, Math.floor(current / 2));
      calmSince = now();
    },
    get current() {
      return current;
    },
  };
}
