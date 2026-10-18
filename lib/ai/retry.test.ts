import { APICallError } from "ai";
import { describe, expect, it } from "vitest";

import {
  MAX_BACKOFF_MS,
  abortableSleep,
  backoffMs,
  classifyError,
  retryAfterMs,
  withRetries,
  type RetryOptions,
} from "./retry";

const apiError = (
  statusCode?: number,
  responseHeaders: Record<string, string> = {},
  isRetryable?: boolean,
) =>
  new APICallError({
    message: `HTTP ${statusCode ?? "none"}`,
    url: "https://api.example.test",
    requestBodyValues: {},
    statusCode,
    responseHeaders,
    ...(isRetryable === undefined ? {} : { isRetryable }),
  });
const now = () => 0;

describe("error classification (ENGINE.md section 16.5)", () => {
  it.each([
    [400, false, "provider_error"],
    [401, false, "provider_error"],
    [403, false, "provider_error"],
    [404, false, "provider_error"],
    [408, true, "timeout"],
    [409, false, "provider_error"],
    [422, false, "provider_error"],
    [429, true, "rate_limited"],
    [500, true, "provider_error"],
    [502, true, "provider_error"],
    [503, true, "provider_error"],
    [529, true, "rate_limited"],
  ] as const)("HTTP %i is retryable=%s with code %s", (status, retryable, code) => {
    expect(classifyError(apiError(status), now)).toMatchObject({ status, retryable, code });
  });

  it("marks only 429 and 529 as rate limits", () => {
    expect([429, 529, 503].map((s) => classifyError(apiError(s), now).rateLimited)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("retries timeouts and network failures and treats anything else as final", () => {
    expect(classifyError(new DOMException("t", "TimeoutError"), now)).toMatchObject({
      retryable: true,
      code: "timeout",
    });
    expect(classifyError(apiError(undefined, {}, true), now)).toMatchObject({
      retryable: true,
      status: null,
    });
    expect(classifyError(new DOMException("a", "AbortError"), now)).toMatchObject({
      retryable: false,
      code: "provider_error",
    });
    expect(classifyError(new Error("x"), now)).toMatchObject({
      retryable: false,
      code: "provider_error",
    });
  });
});

describe("retry-after", () => {
  const at = Date.UTC(2026, 9, 18, 9, 0, 0);

  it.each([
    [{ "retry-after": "2" }, 2_000],
    [{ "retry-after": "1.5" }, 1_500],
    [{ "retry-after-ms": "250", "retry-after": "9" }, 250],
    [{ "retry-after": new Date(at + 30_000).toUTCString() }, 30_000],
    [{ "retry-after": new Date(at - 5_000).toUTCString() }, 0],
    [{ "retry-after": "soon" }, null],
    [{ "retry-after": " " }, null],
    [{}, null],
  ])("reads %o as %s ms against the injected clock", (headers, expected) => {
    expect(retryAfterMs(headers, at)).toBe(expected);
  });

  it("is read from the error's response headers", () => {
    expect(classifyError(apiError(429, { "retry-after": "3" }), now).retryAfterMs).toBe(3_000);
  });
});

describe("backoff", () => {
  it("backs off exponentially with jitter and never waits more than 30 s", () => {
    expect(backoffMs(0, () => 0.5)).toBe(1_000);
    expect(backoffMs(2, () => 0)).toBe(2_000);
    expect(backoffMs(10, () => 0.999)).toBe(MAX_BACKOFF_MS);
  });
});

/** withRetries over scripted failures (`undefined` = success), with recorded waits. */
function retries(failures: readonly unknown[], overrides: Partial<RetryOptions> = {}) {
  const waits: number[] = [];
  const signals: (AbortSignal | undefined)[] = [];
  let rateLimited = 0;
  let calls = 0;
  const options: RetryOptions = {
    maxRetries: 3,
    sleep: async (ms, signal) => {
      waits.push(ms);
      signals.push(signal);
    },
    random: () => 0.5,
    now: () => 0,
    deadline: 120_000,
    onRateLimited: () => {
      rateLimited += 1;
    },
    onBackoff: () => undefined,
    ...overrides,
  };
  const fn = async () => {
    const failure = failures[calls];
    calls += 1;
    if (failure !== undefined) throw failure;
    return "done";
  };
  return {
    run: () => withRetries(fn, options),
    waits,
    signals,
    calls: () => calls,
    rateLimited: () => rateLimited,
  };
}

describe("withRetries", () => {
  it("waits for retry-after when it fits under 30 s, then succeeds", async () => {
    const r = retries([apiError(429, { "retry-after": "2" })]);

    await expect(r.run()).resolves.toBe("done");
    expect(r.waits).toEqual([2_000]);
    expect(r.rateLimited()).toBe(1);
  });

  it("stops retrying when retry-after is longer than 30 s", async () => {
    const limited = apiError(429, { "retry-after": "120" });
    const r = retries([limited, limited]);

    await expect(r.run()).rejects.toBe(limited);
    expect(r.calls()).toBe(1);
    expect(r.waits).toEqual([]);
  });

  it("stops retrying when the wait would end after the call budget", async () => {
    const outage = apiError(503);
    const r = retries([outage, outage], { now: () => 119_500, deadline: 120_000 });

    await expect(r.run()).rejects.toBe(outage);
    expect(r.calls()).toBe(1);
  });

  it("gives up after maxRetries and reports every rate limit, the final one included", async () => {
    const limited = apiError(429, { "retry-after": "0" });
    const r = retries([limited, limited, limited], { maxRetries: 1 });

    await expect(r.run()).rejects.toBe(limited);
    expect(r.calls()).toBe(2);
    expect(r.rateLimited()).toBe(2);
  });

  it("never retries a rejected request", async () => {
    const rejected = apiError(400);
    const r = retries([rejected]);

    await expect(r.run()).rejects.toBe(rejected);
    expect(r.calls()).toBe(1);
  });

  it("hands the call's signal to sleep", async () => {
    const controller = new AbortController();
    const r = retries([apiError(503)], { signal: controller.signal });

    await r.run();

    expect(r.signals).toEqual([controller.signal]);
  });

  it("stops as soon as the signal has aborted", async () => {
    const controller = new AbortController();
    const reason = new Error("cancelled");
    const limited = apiError(429, { "retry-after": "0" });
    const duringWait = retries([limited, limited], {
      signal: controller.signal,
      sleep: async () => controller.abort(reason),
    });
    const before = retries([limited], { signal: AbortSignal.abort(reason) });

    await expect(duringWait.run()).rejects.toBe(reason);
    expect(duringWait.calls()).toBe(1);
    await expect(before.run()).rejects.toBe(limited);
    expect(before.calls()).toBe(1);
  });
});

describe("abortableSleep", () => {
  it("resolves after the wait", async () => {
    await expect(abortableSleep(1)).resolves.toBeUndefined();
  });

  it("rejects with the signal's reason as soon as it aborts, or at once if it already has", async () => {
    const controller = new AbortController();
    const reason = new Error("cancelled");
    const pending = abortableSleep(60_000, controller.signal);

    controller.abort(reason);

    await expect(pending).rejects.toBe(reason);
    await expect(abortableSleep(10, AbortSignal.abort(reason))).rejects.toBe(reason);
  });
});
