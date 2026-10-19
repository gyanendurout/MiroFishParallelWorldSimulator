/**
 * AppError root (CONVENTIONS.md section 4.3) and exactly one base class per wire code of API.md
 * sections 1.2 and 9.1, which are authoritative for `code`, HTTP `status` and the `details` shapes,
 * plus two thin subclasses with a fixed `details.reason` (ForbiddenOriginError, JobEnqueueError).
 * Messages are safe to show users (CONVENTIONS.md section 4.4); the cause stays in server logs.
 * Every class sets `name` from a string literal, so minified class names never reach logs.
 */

export const API_ERROR_CODES = [
  "VALIDATION",
  "NOT_FOUND",
  "CONFLICT",
  "LIMIT_EXCEEDED",
  "UPSTREAM_AI",
  "UPSTREAM_DB",
  "INTERNAL",
  "UNAUTHORIZED",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export type ValidationIssue = {
  readonly path: string;
  readonly message: string;
  readonly code: string;
};
/** `{ issues }` for Zod failures, `{ reason, … }` otherwise (unsupported_type, blocked_address, …). */
export type ValidationDetails =
  | { readonly issues: readonly ValidationIssue[] }
  | { readonly reason: string; readonly [key: string]: unknown };
export type LimitDetails = {
  readonly limit: string;
  readonly max: number;
  readonly actual?: number;
  readonly reason?: string;
};
export type UpstreamAiReason =
  "provider_unavailable" | "provider_not_configured" | "output_invalid" | "provider_error";
export type UpstreamAiDetails = {
  readonly provider: string;
  readonly reason: UpstreamAiReason;
  /** How long the provider asked callers to wait (its `retry-after`), when it said. */
  readonly retryAfterMs?: number;
};
export type ErrorOptions = { readonly cause?: unknown };

/** The error envelope (API.md section 1.1; `ApiErr` in lib/utils/api.ts has the same shape). */
export type AppErrorEnvelope = {
  readonly ok: false;
  readonly error: {
    readonly code: ApiErrorCode;
    readonly message: string;
    readonly details?: unknown;
  };
};

type AppErrorSpec = {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly retryable: boolean;
  readonly message: string;
  readonly details?: unknown;
};

export class AppError extends Error {
  readonly code: ApiErrorCode;
  /** HTTP status of the response (API.md section 1.2). */
  readonly status: number;
  /** Whether a job step may retry (CONVENTIONS.md sections 4.2 and 4.3). */
  readonly retryable: boolean;
  readonly details: unknown;

  constructor(spec: AppErrorSpec, options: ErrorOptions = {}) {
    super(spec.message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "AppError";
    this.code = spec.code;
    this.status = spec.status;
    this.retryable = spec.retryable;
    this.details = spec.details;
  }

  /** `{ ok: false, error: { code, message, details? } }`: never the cause or a stack. */
  toEnvelope(): AppErrorEnvelope {
    const error = { code: this.code, message: this.message };
    return {
      ok: false,
      error: this.details === undefined ? error : { ...error, details: this.details },
    };
  }
}

/** 400: a body, query or param fails validation; also unsupported files and unfetchable URLs. */
export class ValidationError extends AppError {
  constructor(message: string, details: ValidationDetails, options?: ErrorOptions) {
    super({ code: "VALIDATION", status: 400, retryable: false, message, details }, options);
    this.name = "ValidationError";
  }
}

/** 404: the id does not exist or belongs to another scenario. */
export class NotFoundError extends AppError {
  constructor(subject: string, options?: ErrorOptions) {
    super(
      { code: "NOT_FOUND", status: 404, retryable: false, message: `${subject} not found.` },
      options,
    );
    this.name = "NotFoundError";
  }
}

/** 409: duplicates and other conflicts; `details = { reason, status? }` (status of the aggregate). */
export class ConflictError extends AppError {
  constructor(message: string, reason: string, status?: string, options?: ErrorOptions) {
    const details = status === undefined ? { reason } : { reason, status };
    super({ code: "CONFLICT", status: 409, retryable: false, message, details }, options);
    this.name = "ConflictError";
  }
}

/** 409: a transition the aggregate's current status does not allow (DATA_MODEL.md section 8). */
export class InvalidStateError extends ConflictError {
  constructor(message: string, reason: string, status?: string, options?: ErrorOptions) {
    super(message, reason, status, options);
    this.name = "InvalidStateError";
  }
}

/** 413 byte caps, 422 domain limits including cost caps (default), 429 queue full or throttled. */
export class LimitExceededError extends AppError {
  constructor(
    message: string,
    details: LimitDetails,
    status: 413 | 422 | 429 = 422,
    options?: ErrorOptions,
  ) {
    super({ code: "LIMIT_EXCEEDED", status, retryable: false, message, details }, options);
    this.name = "LimitExceededError";
  }
}

/**
 * 502 for a bad provider answer (invalid output, rejected request); 503 when unavailable or not
 * configured. Only an outage (`provider_unavailable`) is retryable: retrying cannot fix the rest.
 */
export class UpstreamAiError extends AppError {
  constructor(message: string, details: UpstreamAiDetails, options?: ErrorOptions) {
    const isBadAnswer = details.reason === "output_invalid" || details.reason === "provider_error";
    super(
      {
        code: "UPSTREAM_AI",
        status: isBadAnswer ? 502 : 503,
        retryable: details.reason === "provider_unavailable",
        message,
        details,
      },
      options,
    );
    this.name = "UpstreamAiError";
  }
}

/** 503: database unreachable, pool timeout, serialisation failure after retry. */
export class UpstreamDbError extends AppError {
  constructor(message = "The database is unavailable. Try again shortly.", options?: ErrorOptions) {
    super({ code: "UPSTREAM_DB", status: 503, retryable: true, message }, options);
    this.name = "UpstreamDbError";
  }
}

/** 401: the access gate is on and the cookie is missing or invalid, or the code was wrong. */
export class UnauthorizedError extends AppError {
  constructor(
    message = "Access code required",
    options?: ErrorOptions,
    status: 401 | 403 = 401,
    details?: { readonly reason: string },
  ) {
    super({ code: "UNAUTHORIZED", status, retryable: false, message, details }, options);
    this.name = "UnauthorizedError";
  }
}

/** 403: a state-changing request whose Origin is present and foreign (API.md section 9). */
export class ForbiddenOriginError extends UnauthorizedError {
  constructor(options?: ErrorOptions) {
    super("This request came from another site.", options, 403, { reason: "forbidden_origin" });
    this.name = "ForbiddenOriginError";
  }
}

export const INTERNAL_MESSAGE =
  "Something went wrong. Try again; if it keeps failing, share the request id.";

/** 500: anything unexpected; 503 (retryable) when a job could not be enqueued. */
export class InternalError extends AppError {
  constructor(
    message = INTERNAL_MESSAGE,
    options?: ErrorOptions,
    status: 500 | 503 = 500,
    details?: { readonly reason: string },
  ) {
    super({ code: "INTERNAL", status, retryable: status === 503, message, details }, options);
    this.name = "InternalError";
  }
}

/** 503, retryable: the job could not be enqueued; its new rows are marked failed (ARCHITECTURE §12). */
export class JobEnqueueError extends InternalError {
  constructor(
    message = "The job could not be started. Try again, or use Resume.",
    options?: ErrorOptions,
  ) {
    super(message, options, 503, { reason: "job_enqueue_failed" });
    this.name = "JobEnqueueError";
  }
}

/** 422 above a domain cap (API.md section 1.6); values below a minimum are 400 through Zod (PD-6). */
export function assertWithinLimit(limit: string, actual: number, max: number, unit: string): void {
  if (actual > max) {
    throw new LimitExceededError(`At most ${max} ${unit} allowed (got ${actual}).`, {
      limit,
      max,
      actual,
    });
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/**
 * Any thrown value as an AppError. Unknown values become INTERNAL (500) with the generic message in
 * every environment (CONVENTIONS.md section 4.2); the original is kept as `cause` for the server log.
 */
export function toAppError(error: unknown): AppError {
  return isAppError(error) ? error : new InternalError(INTERNAL_MESSAGE, { cause: error });
}
