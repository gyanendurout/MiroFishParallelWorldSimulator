import "server-only";

import { z } from "zod";

import {
  LimitExceededError,
  ValidationError,
  toAppError,
  type AppError,
  type AppErrorEnvelope,
  type ValidationIssue,
} from "./errors";
import { createLogger } from "./logger";

/** Wire envelope (API.md section 1.1): every JSON response and every server-action result. */
export type ApiOk<T> = { readonly ok: true; readonly data: T };
export type ApiErr = AppErrorEnvelope;
export type ApiResult<T> = ApiOk<T> | ApiErr;

export const VALIDATION_MESSAGE = "Some fields need attention.";
/** The `[id]` segment shared by every resource route. */
export const IdParams = z.object({ id: z.uuid() });

const log = createLogger("api");

export function ok<T>(data: T): ApiOk<T> {
  return { ok: true, data };
}

/** Zod issues as `details.issues` (API.md section 1.2): dotted path, message, code. */
export function zodIssues(error: z.ZodError): readonly ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    message: issue.message,
    code: issue.code,
  }));
}

/** Zod parse at a boundary: the output, or VALIDATION with `details.issues`. */
export function parseWith<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new ValidationError(VALIDATION_MESSAGE, { issues: zodIssues(parsed.error) });
}

function asAppError(error: unknown): AppError {
  if (error instanceof z.ZodError) {
    return new ValidationError(VALIDATION_MESSAGE, { issues: zodIssues(error) }, { cause: error });
  }
  return toAppError(error);
}

/** Any thrown value as `{ status, body }` (API.md sections 1.2, 9.1); unknown errors never leak. */
export function toApiError(error: unknown): { readonly status: number; readonly body: ApiErr } {
  const appError = asAppError(error);
  return { status: appError.status, body: appError.toEnvelope() };
}

/** Server-action wrapper: the route envelope, never throws to the client (CONVENTIONS.md 4.2). */
export async function runAction<T>(fn: () => Promise<T>): Promise<ApiResult<T>> {
  try {
    return ok(await fn());
  } catch (error) {
    const { status, body } = toApiError(error);
    if (status >= 500) log.error("action.error", { code: body.error.code, err: error });
    return body;
  }
}

export type BodyCapReason = "upload_too_large" | "body_too_large";

function tooLarge(max: number, actual: number, reason: BodyCapReason): LimitExceededError {
  const isUpload = reason === "upload_too_large";
  const message = isUpload
    ? "Upload too large (max 4 MB per file)."
    : "Request too large (max 1 MB).";
  const limit = isUpload ? "MAX_UPLOAD_REQUEST_BYTES" : "MAX_JSON_BODY_BYTES";
  return new LimitExceededError(message, { reason, limit, max, actual }, 413);
}

function joinChunks(chunks: readonly Uint8Array[], total: number): Uint8Array {
  const joined = new Uint8Array(total);
  chunks.reduce((offset, chunk) => {
    joined.set(chunk, offset);
    return offset + chunk.byteLength;
  }, 0);
  return joined;
}

/** Reads the body, failing with 413 as soon as it passes `maxBytes` (declared or streamed bytes). */
export async function readBodyCapped(
  request: Request,
  maxBytes: number,
  reason: BodyCapReason,
): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw tooLarge(maxBytes, declared, reason);
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return joinChunks(chunks, total);
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw tooLarge(maxBytes, total, reason);
    }
    chunks.push(value);
  }
}

/** Empty body → `{}`; invalid JSON → VALIDATION (`reason: "invalid_json"`). */
export function parseJsonBytes(bytes: Uint8Array): unknown {
  if (bytes.byteLength === 0) return {};
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch (error) {
    throw new ValidationError(
      "The request body is not valid JSON.",
      { reason: "invalid_json" },
      { cause: error },
    );
  }
}
