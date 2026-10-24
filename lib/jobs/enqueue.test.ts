import { afterEach, describe, expect, it, vi } from "vitest";

import { JobEnqueueError } from "@/lib/utils/errors";

import { getJobDriver } from "./driver";
import { enqueueFailure, enqueueOrFail } from "./enqueue";

const EVENT = {
  name: "scenario/extract.requested" as const,
  id: "extract:0192f1c4-0000-7000-8000-000000000001:1",
  data: { scenarioId: "0192f1c4-0000-7000-8000-000000000001" },
};

afterEach(() => vi.restoreAllMocks());

describe("enqueueOrFail (ARCHITECTURE §12)", () => {
  it("enqueues and leaves the aggregate alone on success", async () => {
    const enqueue = vi.spyOn(getJobDriver(), "enqueue").mockResolvedValue(undefined);
    const onFailure = vi.fn(async () => undefined);
    await enqueueOrFail(EVENT, onFailure);
    expect(enqueue).toHaveBeenCalledWith(EVENT);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("marks the aggregate failed and answers 503 job_enqueue_failed, keeping the cause", async () => {
    const cause = new Error("inngest unreachable");
    vi.spyOn(getJobDriver(), "enqueue").mockRejectedValue(cause);
    const onFailure = vi.fn(async () => undefined);
    const error = await enqueueOrFail(EVENT, onFailure).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(JobEnqueueError);
    expect((error as JobEnqueueError).cause).toBe(cause);
    expect(onFailure).toHaveBeenCalledWith(cause);
  });

  it("still answers 503 when marking the failure fails too", async () => {
    vi.spyOn(getJobDriver(), "enqueue").mockRejectedValue(new Error("down"));
    const error = await enqueueOrFail(EVENT, async () => {
      throw new Error("db down too");
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(JobEnqueueError);
  });

  it("builds the ErrorInfo written on failure", () => {
    const info = enqueueFailure(
      "The extraction could not be started.",
      new Date("2026-10-18T09:00:00Z"),
    );
    expect(info).toEqual({
      code: "job_enqueue_failed",
      message: "The extraction could not be started.",
      at: "2026-10-18T09:00:00.000Z",
    });
  });
});
