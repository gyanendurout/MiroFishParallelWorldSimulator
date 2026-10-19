import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AppError,
  ConflictError,
  ForbiddenOriginError,
  INTERNAL_MESSAGE,
  InternalError,
  InvalidStateError,
  JobEnqueueError,
  LimitExceededError,
  NotFoundError,
  UnauthorizedError,
  UpstreamAiError,
  UpstreamDbError,
  ValidationError,
  assertWithinLimit,
  isAppError,
  toAppError,
} from "./errors";

const limit = { limit: "MAX_SEEDS", max: 20, actual: 21 };
const upload = {
  limit: "MAX_UPLOAD_BYTES",
  max: 4_194_304,
  actual: 5_000_000,
  reason: "upload_too_large",
};
const queue = { limit: "MAX_QUEUED_RUNS", max: 28 };
const groupCap = { limit: "group_cost_cap", max: 1, actual: 2 };

const CASES: readonly (readonly [AppError, string, number, unknown])[] = [
  [new ValidationError("Bad", { issues: [] }), "VALIDATION", 400, { issues: [] }],
  [
    new ValidationError("This address can't be fetched.", { reason: "blocked_address" }),
    "VALIDATION",
    400,
    { reason: "blocked_address" },
  ],
  [new UnauthorizedError(), "UNAUTHORIZED", 401, undefined],
  [new ForbiddenOriginError(), "UNAUTHORIZED", 403, { reason: "forbidden_origin" }],
  [new NotFoundError("Scenario"), "NOT_FOUND", 404, undefined],
  [
    new ConflictError("Already a seed", "duplicate_seed"),
    "CONFLICT",
    409,
    { reason: "duplicate_seed" },
  ],
  [
    new InvalidStateError("Locked", "locked_after_world", "ready"),
    "CONFLICT",
    409,
    { reason: "locked_after_world", status: "ready" },
  ],
  [new LimitExceededError("Too big", upload, 413), "LIMIT_EXCEEDED", 413, upload],
  [new LimitExceededError("Too many", limit), "LIMIT_EXCEEDED", 422, limit],
  [new LimitExceededError("Over cap", groupCap), "LIMIT_EXCEEDED", 422, groupCap],
  [new LimitExceededError("Queue full", queue, 429), "LIMIT_EXCEEDED", 429, queue],
  [
    new UpstreamAiError("Down", { provider: "anthropic", reason: "provider_unavailable" }),
    "UPSTREAM_AI",
    503,
    { provider: "anthropic", reason: "provider_unavailable" },
  ],
  [
    new UpstreamAiError("No key", { provider: "anthropic", reason: "provider_not_configured" }),
    "UPSTREAM_AI",
    503,
    { provider: "anthropic", reason: "provider_not_configured" },
  ],
  [
    new UpstreamAiError("Bad output", { provider: "anthropic", reason: "output_invalid" }),
    "UPSTREAM_AI",
    502,
    { provider: "anthropic", reason: "output_invalid" },
  ],
  [new UpstreamDbError(), "UPSTREAM_DB", 503, undefined],
  [new InternalError(), "INTERNAL", 500, undefined],
  [
    new InternalError("Not started", undefined, 503, { reason: "job_enqueue_failed" }),
    "INTERNAL",
    503,
    { reason: "job_enqueue_failed" },
  ],
  [new JobEnqueueError(), "INTERNAL", 503, { reason: "job_enqueue_failed" }],
];

describe("AppError classes (API.md section 9.1, one base class per wire code)", () => {
  it.each(CASES)("%s maps to %s %i", (error, code, status, details) => {
    expect(error).toBeInstanceOf(AppError);
    expect({ code: error.code, status: error.status, details: error.details }).toEqual({
      code,
      status,
      details,
    });
  });

  it.each([
    [new ValidationError("x", { reason: "r" }), false],
    [new NotFoundError("Run"), false],
    [new ConflictError("x", "r"), false],
    [new LimitExceededError("x", limit), false],
    [new LimitExceededError("x", queue, 429), false],
    [new UpstreamAiError("x", { provider: "openai", reason: "output_invalid" }), false],
    [new UpstreamAiError("x", { provider: "openai", reason: "provider_error" }), false],
    [new UpstreamAiError("x", { provider: "openai", reason: "provider_unavailable" }), true],
    [new UpstreamAiError("x", { provider: "openai", reason: "provider_not_configured" }), false],
    [new UpstreamDbError(), true],
    [new UnauthorizedError(), false],
    [new ForbiddenOriginError(), false],
    [new InternalError(), false],
    [new InternalError(undefined, undefined, 503), true],
    [new JobEnqueueError(), true],
  ] as const)("%s has retryable=%s", (error, retryable) => {
    expect(error.retryable).toBe(retryable);
  });

  it("carries the provider's retry-after on an outage", () => {
    const error = new UpstreamAiError("Down", {
      provider: "anthropic",
      reason: "provider_unavailable",
      retryAfterMs: 120_000,
    });

    expect(error).toMatchObject({
      status: 503,
      retryable: true,
      details: { provider: "anthropic", reason: "provider_unavailable", retryAfterMs: 120_000 },
    });
  });

  it("uses safe default messages", () => {
    expect(new NotFoundError("Scenario").message).toBe("Scenario not found.");
    expect(new UnauthorizedError().message).toBe("Access code required");
    expect(new UpstreamDbError().message).toMatch(/database/i);
    expect(new InternalError().message).toBe(INTERNAL_MESSAGE);
    expect(new ForbiddenOriginError().message).toBe("This request came from another site.");
    expect(new JobEnqueueError().message).toBe(
      "The job could not be started. Try again, or use Resume.",
    );
  });

  it("keeps the subclass relation, the cause and the class name", () => {
    const cause = new Error("socket closed");
    const error = new UpstreamDbError(undefined, { cause });

    expect(new InvalidStateError("x", "y")).toBeInstanceOf(ConflictError);
    expect(new InvalidStateError("x", "y").name).toBe("InvalidStateError");
    expect(new ForbiddenOriginError()).toBeInstanceOf(UnauthorizedError);
    expect(new JobEnqueueError()).toBeInstanceOf(InternalError);
    expect(new JobEnqueueError(undefined, { cause }).cause).toBe(cause);
    expect(error).toBeInstanceOf(Error);
    expect(error.cause).toBe(cause);
    expect(error.name).toBe("UpstreamDbError");
  });

  // A minifier may rename classes, so `name` must not come from the constructor's name.
  it.each([
    ["ValidationError", ValidationError, () => new ValidationError("x", { reason: "r" })],
    ["NotFoundError", NotFoundError, () => new NotFoundError("Run")],
    ["ConflictError", ConflictError, () => new ConflictError("x", "r")],
    ["InvalidStateError", InvalidStateError, () => new InvalidStateError("x", "r")],
    ["LimitExceededError", LimitExceededError, () => new LimitExceededError("x", limit)],
    [
      "UpstreamAiError",
      UpstreamAiError,
      () => new UpstreamAiError("x", { provider: "openai", reason: "output_invalid" }),
    ],
    ["UpstreamDbError", UpstreamDbError, () => new UpstreamDbError()],
    ["UnauthorizedError", UnauthorizedError, () => new UnauthorizedError()],
    ["ForbiddenOriginError", ForbiddenOriginError, () => new ForbiddenOriginError()],
    ["InternalError", InternalError, () => new InternalError()],
    ["JobEnqueueError", JobEnqueueError, () => new JobEnqueueError()],
  ] as const)("%s keeps its name when the class name is mangled", (name, errorClass, create) => {
    const original = Object.getOwnPropertyDescriptor(errorClass, "name");
    Object.defineProperty(errorClass, "name", { value: "e", configurable: true });
    try {
      expect(create().name).toBe(name);
    } finally {
      if (original) Object.defineProperty(errorClass, "name", original);
    }
  });
});

describe("toEnvelope", () => {
  it("renders the API error envelope, with details only when present", () => {
    const notFound = new NotFoundError("Run").toEnvelope();
    const conflict = new ConflictError(
      "Stop the jobs first.",
      "jobs_active",
      "ingesting",
    ).toEnvelope();

    expect(notFound).toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: "Run not found." },
    });
    expect(notFound.error).not.toHaveProperty("details");
    expect(conflict).toEqual({
      ok: false,
      error: {
        code: "CONFLICT",
        message: "Stop the jobs first.",
        details: { reason: "jobs_active", status: "ingesting" },
      },
    });
  });

  it("never carries the cause onto the wire", () => {
    const error = new InternalError(undefined, { cause: new Error("password=hunter2") });

    expect(JSON.stringify(error.toEnvelope())).not.toContain("hunter2");
  });
});

describe("assertWithinLimit", () => {
  it("accepts values up to the cap", () => {
    expect(() => assertWithinLimit("MAX_REPLICAS", 7, 7, "replicas")).not.toThrow();
    expect(() => assertWithinLimit("MAX_REPLICAS", 0, 7, "replicas")).not.toThrow();
  });

  it("throws 422 LIMIT_EXCEEDED above the cap, naming the limit (PD-6)", () => {
    expect(() => assertWithinLimit("MAX_REPLICAS", 9, 7, "replicas")).toThrow(
      expect.objectContaining({
        code: "LIMIT_EXCEEDED",
        status: 422,
        message: "At most 7 replicas allowed (got 9).",
        details: { limit: "MAX_REPLICAS", max: 7, actual: 9 },
      }),
    );
  });
});

describe("isAppError", () => {
  it("recognises AppError instances only", () => {
    expect(isAppError(new NotFoundError("Run"))).toBe(true);
    expect(isAppError(new Error("x"))).toBe(false);
    expect(isAppError({ code: "NOT_FOUND", status: 404, message: "x" })).toBe(false);
    expect(isAppError(undefined)).toBe(false);
  });
});

describe("toAppError", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("returns an AppError unchanged", () => {
    const error = new ConflictError("Busy", "jobs_active");

    expect(toAppError(error)).toBe(error);
  });

  it("wraps anything else as INTERNAL 500 and keeps it as the cause", () => {
    const cause = new Error("db socket closed");

    const wrapped = toAppError(cause);

    expect(wrapped).toBeInstanceOf(InternalError);
    expect({ code: wrapped.code, status: wrapped.status, cause: wrapped.cause }).toEqual({
      code: "INTERNAL",
      status: 500,
      cause,
    });
  });

  it.each(["production", "development", "test"])(
    "uses the generic message for unknown errors with NODE_ENV=%s",
    (mode) => {
      vi.stubEnv("NODE_ENV", mode);
      const cause = new Error("connect ECONNREFUSED 10.0.0.5:5432");

      const wrapped = toAppError(cause);

      expect(wrapped.message).toBe(INTERNAL_MESSAGE);
      expect(wrapped.cause).toBe(cause);
    },
  );

  it("wraps thrown values that are not errors the same way", () => {
    const wrapped = toAppError("plain string");

    expect(wrapped.message).toBe(INTERNAL_MESSAGE);
    expect(wrapped.cause).toBe("plain string");
  });
});
