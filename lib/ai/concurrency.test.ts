import { describe, expect, it } from "vitest";

import { ENV_TUNABLES } from "@/lib/config/limits";

import { HARD_CONCURRENCY_MAX, LIMITER_RAMP_MS, createLimiter } from "./concurrency";

describe("adaptive limiter (ENGINE.md section 16.5)", () => {
  it("starts at 4, halves on a rate limit and doubles after 10 calm seconds", async () => {
    let clock = 0;
    const limiter = createLimiter({ limit: 12, now: () => clock });

    expect(limiter.current).toBe(4);
    limiter.onRateLimited();
    expect(limiter.current).toBe(2);
    clock += LIMITER_RAMP_MS;
    await limiter.run(async () => undefined);
    expect(limiter.current).toBe(4);
  });

  it("halves at most once per ramp interval", () => {
    let clock = 0;
    const limiter = createLimiter({ limit: 16, now: () => clock });

    limiter.onRateLimited();
    limiter.onRateLimited();
    expect(limiter.current).toBe(2);
    clock += LIMITER_RAMP_MS;
    limiter.onRateLimited();
    expect(limiter.current).toBe(1);
  });

  it("never ramps above the AI_CONCURRENCY maximum", async () => {
    let clock = 0;
    const limiter = createLimiter({ limit: 99, now: () => clock });

    for (let ramp = 0; ramp < 4; ramp += 1) {
      clock += LIMITER_RAMP_MS;
      await limiter.run(async () => undefined);
    }

    expect(HARD_CONCURRENCY_MAX).toBe(ENV_TUNABLES.AI_CONCURRENCY.max);
    expect(limiter.current).toBe(HARD_CONCURRENCY_MAX);
  });

  it("never runs more tasks at once than allowed", async () => {
    const limiter = createLimiter({ limit: 2, now: () => 0 });
    let running = 0;
    let peak = 0;
    const task = async () => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
    };

    await Promise.all(Array.from({ length: 6 }, () => limiter.run(task)));

    expect(peak).toBe(2);
  });

  it("rejects a queued task with the signal's reason and gives its place back", async () => {
    const limiter = createLimiter({ limit: 1, now: () => 0 });
    const controller = new AbortController();
    const reason = new Error("cancelled");
    let unblock = (): void => undefined;
    const holding = limiter.run(
      () =>
        new Promise<void>((resolve) => {
          unblock = resolve;
        }),
    );
    const queued = limiter.run(async () => "never runs", controller.signal);

    controller.abort(reason);
    await expect(queued).rejects.toBe(reason);
    unblock();
    await holding;

    await expect(limiter.run(async () => "next")).resolves.toBe("next");
  });

  it("refuses to start a task whose signal has already aborted", async () => {
    const limiter = createLimiter({ limit: 4, now: () => 0 });
    const reason = new Error("cancelled");
    let started = false;

    await expect(
      limiter.run(async () => {
        started = true;
      }, AbortSignal.abort(reason)),
    ).rejects.toBe(reason);
    expect(started).toBe(false);
    await expect(limiter.run(async () => "free")).resolves.toBe("free");
  });
});
