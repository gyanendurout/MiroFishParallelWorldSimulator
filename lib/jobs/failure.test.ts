import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { NotFoundError, ValidationError } from "@/lib/utils/errors";

import type { ProgressReporter } from "./driver";
import {
  INVALID_JOB_INPUT_MESSAGE,
  JOB_ERROR_MESSAGE_MAX_CHARS,
  JOB_FAILED_MESSAGE,
  jobErrorInfo,
  jobErrorMessage,
  logJobFailure,
  loggableError,
  writeJobFailure,
} from "./failure";

/** The JSON lines the logger wrote to stderr (warn and error), silenced. */
function captureStderr(): () => Record<string, unknown>[] {
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  return () =>
    stderr.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);
}

const zodError = () => {
  const parsed = z
    .object({ items: z.array(z.object({ price: z.number() })) })
    .safeParse({ items: [{ price: "the secret price" }] });
  if (parsed.success) throw new Error("expected the parse to fail");
  return parsed.error;
};

describe("the driver layer's failure record (API.md section 5.2)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("names the AppError code, else the error's name, else INTERNAL", () => {
    expect(jobErrorInfo(new NotFoundError("Run"))).toEqual({
      code: "NOT_FOUND",
      message: "Run not found.",
    });
    expect(jobErrorInfo(new TypeError("bad input"))).toMatchObject({ code: "TypeError" });
    expect(jobErrorInfo("thrown text")).toMatchObject({ code: "INTERNAL" });
  });

  it("shows users an AppError's own message and a generic one for anything else (M9)", () => {
    const internal = new TypeError("Cannot read properties of undefined (reading 'apiKey')");

    expect(jobErrorMessage(new ValidationError("Bad chunk.", { reason: "bad_input" }))).toBe(
      "Bad chunk.",
    );
    expect(jobErrorMessage(internal)).toBe(JOB_FAILED_MESSAGE);
    expect(jobErrorMessage("thrown text")).toBe(JOB_FAILED_MESSAGE);
    expect(jobErrorMessage(zodError())).toBe(INVALID_JOB_INPUT_MESSAGE);
  });

  it("cuts messages to the ErrorInfo limit", () => {
    const long = new ValidationError("x".repeat(600), { reason: "bad_input" });

    expect(jobErrorMessage(long)).toHaveLength(JOB_ERROR_MESSAGE_MAX_CHARS);
  });

  it("cuts at 500 characters without splitting a surrogate pair (M7)", () => {
    const emoji = "\u{1F3D3}";
    const long = new ValidationError(`${"a".repeat(499)}${emoji.repeat(5)}`, { reason: "x" });

    const cut = jobErrorMessage(long);

    expect(cut).toBe(`${"a".repeat(499)}${emoji}`);
    expect(cut.isWellFormed()).toBe(true);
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
    const stderr = captureStderr();
    const unavailable = (): ProgressReporter => {
      throw new Error("database unavailable");
    };

    await expect(
      writeJobFailure(unavailable, { step: null, attempt: 1, message: "x" }, "extract-knowledge"),
    ).resolves.toBeUndefined();

    expect(stderr()).toContainEqual(
      expect.objectContaining({
        msg: "job driver: could not write the error event",
        job: "extract-knowledge",
      }),
    );
  });
});

describe("the failed job's log line (I6)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps an error's name, message, code and cause chain", () => {
    const cause = new TypeError("socket hang up");
    const error = new ValidationError("Bad chunk.", { reason: "bad_input" }, { cause });

    expect(loggableError(error)).toMatchObject({
      name: "ValidationError",
      message: "Bad chunk.",
      code: "VALIDATION",
      cause: { name: "TypeError", message: "socket hang up" },
    });
  });

  it("reduces Zod issues to their paths, never messages or values, anywhere in the chain", () => {
    const wrapped = new Error("schema failed", { cause: zodError() });

    const loggable = loggableError(wrapped) as { cause: unknown };

    expect(loggable.cause).toEqual({ name: "ZodError", issues: ["items.0.price"] });
    expect(JSON.stringify(loggable)).not.toMatch(/secret price|expected number/);
  });

  it("follows the cause of a plain object, such as the Inngest failure mark", () => {
    const mark = { step: "chunk", attempt: 4, code: "INTERNAL", cause: zodError() };

    expect(loggableError(mark)).toEqual({
      step: "chunk",
      attempt: 4,
      code: "INTERNAL",
      cause: { name: "ZodError", issues: ["items.0.price"] },
    });
  });

  it("logs one 'job failed' line with the job, event, step, attempt and error", () => {
    const stderr = captureStderr();

    logJobFailure({
      job: "extract-knowledge",
      eventId: "extract:s:1",
      step: "chunk",
      attempt: 2,
      err: new TypeError("socket hang up"),
    });

    expect(stderr()).toEqual([
      expect.objectContaining({
        level: "error",
        msg: "job failed",
        job: "extract-knowledge",
        eventId: "extract:s:1",
        step: "chunk",
        attempt: 2,
        err: expect.objectContaining({ name: "TypeError", message: "socket hang up" }),
      }),
    ]);
  });
});
