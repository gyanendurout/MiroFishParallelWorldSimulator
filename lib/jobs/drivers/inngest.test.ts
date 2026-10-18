import { NonRetriableError, RetryAfterError, type Inngest } from "inngest";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { LimitExceededError, UpstreamAiError, ValidationError } from "@/lib/utils/errors";

import { eventIds, jobEvent } from "../events";
import { InngestDriver, RUN_CANCEL_ON, failureMarkOf, toInngestError } from "./inngest";

const RUN = "0192f1b4-0000-7000-8000-0000000000e1";
const GROUP = "0192f1b4-0000-7000-8000-0000000000e2";

function recordingClient() {
  const send = vi.fn<(payload: unknown) => Promise<{ ids: string[] }>>(async () => ({ ids: [] }));
  return { send, client: { send } as unknown as Inngest };
}

describe("InngestDriver (ARCHITECTURE.md section 7.5)", () => {
  it("sends events with their deterministic ids and skips empty batches", async () => {
    const { send, client } = recordingClient();
    const driver = new InngestDriver(client);
    const start = jobEvent("run/start.requested", { runGroupId: GROUP }, eventIds.runStart(GROUP));

    await driver.enqueue([]);
    await driver.enqueue(start);

    expect(driver.kind).toBe("inngest");
    expect(send.mock.calls).toEqual([
      [[{ id: `run-start:${GROUP}`, name: "run/start.requested", data: { runGroupId: GROUP } }]],
    ]);
  });

  it("asks Inngest to cancel a run with the run-cancel event id", async () => {
    const { send, client } = recordingClient();

    await new InngestDriver(client).requestCancel({ runGroupId: GROUP, runId: RUN });

    expect(send.mock.calls).toEqual([
      [
        {
          id: `run-cancel:${RUN}`,
          name: "run/cancel.requested",
          data: { runGroupId: GROUP, runId: RUN },
        },
      ],
    ]);
  });
});

describe("failure marks", () => {
  it("reads the failed step and attempt the adapter put in an error's cause", () => {
    const mark = { step: "chunk", attempt: 2, code: "UPSTREAM_AI" };

    expect(failureMarkOf(new NonRetriableError("x", { cause: mark }))).toEqual(mark);
    expect(failureMarkOf(new Error("x", { cause: { step: 3 } }))).toBeNull();
    expect(failureMarkOf("not an error")).toBeNull();
  });
});

describe("Inngest error mapping (ARCHITECTURE.md section 7.5)", () => {
  it("never retries an invalid payload and passes unknown errors through", () => {
    const parsed = z.object({ id: z.uuid() }).safeParse({ id: "x" });
    const unknown = new Error("boom");

    expect(toInngestError(parsed.error)).toMatchObject({
      name: "NonRetriableError",
      message: "Invalid job input.",
    });
    expect(toInngestError(unknown)).toBe(unknown);
  });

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

  it("waits the provider's retry-after, in whole seconds up to 300, before retrying an AI step", () => {
    const unavailable = (retryAfterMs?: number) =>
      new UpstreamAiError("provider busy", {
        provider: "anthropic",
        reason: "provider_unavailable",
        ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
      });
    const soon = unavailable(4_200);
    const plain = unavailable();

    const mapped = [soon, unavailable(900_000)].map(toInngestError);

    expect(mapped.every((error) => error instanceof RetryAfterError)).toBe(true);
    expect(mapped.map((error) => (error as RetryAfterError).retryAfter)).toEqual(["5", "300"]);
    expect((mapped[0] as RetryAfterError).cause).toBe(soon);
    expect(toInngestError(plain)).toBe(plain);
  });

  it("asks Inngest to wait 30 s before retrying a 429 limit", () => {
    const limited = new LimitExceededError("slow down", { limit: "AI_CONCURRENCY", max: 12 }, 429);

    const mapped = toInngestError(limited);

    expect(mapped).toBeInstanceOf(RetryAfterError);
    expect((mapped as RetryAfterError).retryAfter).toBe("30");
  });
});

describe("run cancellation (ARCHITECTURE.md section 7.6)", () => {
  it("cancels a run function when run/cancel.requested names the same run", () => {
    expect(RUN_CANCEL_ON).toEqual([
      { event: "run/cancel.requested", if: "async.data.runId == event.data.runId" },
    ]);
  });
});
