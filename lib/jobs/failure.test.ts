import { afterEach, describe, expect, it, vi } from "vitest";

import { NotFoundError } from "@/lib/utils/errors";

import type { ProgressReporter } from "./driver";
import {
  JOB_ERROR_MESSAGE_MAX_CHARS,
  jobErrorInfo,
  jobErrorMessage,
  writeJobFailure,
} from "./failure";

describe("the driver layer's failure record (API.md section 5.2)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("names the AppError code, else the error's name, else INTERNAL", () => {
    expect(jobErrorInfo(new NotFoundError("Run"))).toEqual({
      code: "NOT_FOUND",
      message: "Run not found.",
    });
    expect(jobErrorInfo(new TypeError("bad input"))).toEqual({
      code: "TypeError",
      message: "bad input",
    });
    expect(jobErrorInfo("thrown text")).toEqual({ code: "INTERNAL", message: "thrown text" });
  });

  it("cuts messages to the ErrorInfo limit", () => {
    expect(jobErrorMessage(new Error("x".repeat(600)))).toHaveLength(JOB_ERROR_MESSAGE_MAX_CHARS);
  });

  it("writes the error event as { step, attempt, message }", async () => {
    const logged: unknown[][] = [];
    const progress: ProgressReporter = {
      update: async () => undefined,
      log: async (...args) => void logged.push(args),
    };

    await writeJobFailure(() => progress, { step: "chunk", attempt: 2, message: "boom" }, "job");

    expect(logged).toEqual([
      ["error", "error", "The job failed.", { step: "chunk", attempt: 2, message: "boom" }],
    ]);
  });

  it("logs instead of throwing when the error event cannot be written", async () => {
    const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const unavailable = (): ProgressReporter => {
      throw new Error("database unavailable");
    };

    await expect(
      writeJobFailure(unavailable, { step: null, attempt: 1, message: "x" }, "extract-knowledge"),
    ).resolves.toBeUndefined();

    const lines = stderr.mock.calls.map(([line]) => JSON.parse(String(line)) as object);
    expect(lines).toContainEqual(
      expect.objectContaining({
        msg: "job driver: could not write the error event",
        job: "extract-knowledge",
      }),
    );
  });
});
