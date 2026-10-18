import { NonRetriableError, RetryAfterError } from "inngest";
import { describe, expect, it } from "vitest";

import { LimitExceededError, UpstreamAiError, ValidationError } from "@/lib/utils/errors";

import { RUN_CANCEL_ON, toInngestError } from "./inngest";

describe("Inngest error mapping (ARCHITECTURE.md section 7.5)", () => {
  it("stops retries for non-retryable app errors and keeps retryable ones", () => {
    const upstream = new UpstreamAiError("provider down", {
      provider: "anthropic",
      reason: "provider_unavailable",
    });

    expect(
      toInngestError(new ValidationError("bad input", { reason: "bad_input" })),
    ).toBeInstanceOf(NonRetriableError);
    expect(toInngestError(upstream)).toBe(upstream);
  });

  it("asks Inngest to wait before retrying a 429 limit", () => {
    const limited = new LimitExceededError("slow down", { limit: "AI_CONCURRENCY", max: 12 }, 429);

    expect(toInngestError(limited)).toBeInstanceOf(RetryAfterError);
  });
});

describe("run cancellation (ARCHITECTURE.md section 7.6)", () => {
  it("cancels a run function when run/cancel.requested names the same run", () => {
    expect(RUN_CANCEL_ON).toEqual([
      { event: "run/cancel.requested", if: "async.data.runId == event.data.runId" },
    ]);
  });
});
