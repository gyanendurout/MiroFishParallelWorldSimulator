import "server-only";

import { cookies } from "next/headers";
import { z } from "zod";

import { getEnv } from "@/lib/config/env";
import { API_LIMITS } from "@/lib/config/limits";

import { ACCESS_COOKIE, readCookie, verifyAccessToken } from "./access-token";
import {
  ForbiddenOriginError,
  LimitExceededError,
  UnauthorizedError,
  ValidationError,
  toAppError,
  type AppError,
  type AppErrorEnvelope,
  type ValidationIssue,
} from "./errors";
import { newId } from "./ids";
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

/**
 * Server actions are POST endpoints of their own: proxy.ts gates pages and /api/*, so each action re-checks the
 * access cookie when ACCESS_CODE is set (ARCHITECTURE.md section 10.5, defence in depth).
 */
async function assertActionAccess(): Promise<void> {
  const code = getEnv().ACCESS_CODE;
  if (!code) return;
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!(await verifyAccessToken(token, code))) throw new UnauthorizedError();
}

/** Server-action wrapper: access re-check, then the route envelope; never throws to the client (CONVENTIONS.md 4.2). */
export async function runAction<T>(fn: () => Promise<T>): Promise<ApiResult<T>> {
  try {
    await assertActionAccess();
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

function joinChunks(chunks: readonly Uint8Array[], total: number): Uint8Array<ArrayBuffer> {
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
): Promise<Uint8Array<ArrayBuffer>> {
  // A missing or malformed content-length is NaN/0 here; the streamed count below still caps it.
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) throw tooLarge(maxBytes, declared, reason);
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

/** A handler's answer: JSON `data` in the success envelope, or a raw Response (streams, exports). */
export type Reply<T = unknown> = {
  readonly status?: 200 | 201 | 202;
  readonly data: T;
  readonly etag?: string;
  readonly headers?: Readonly<Record<string, string>>;
};
export type RouteInput<P, Q, B> = {
  readonly request: Request;
  readonly requestId: string;
  readonly params: P;
  readonly query: Q;
  readonly body: B;
};
export type RouteSpec<P, Q, B> = {
  readonly params?: z.ZodType<P>;
  readonly query?: z.ZodType<Q>;
  /** JSON body (at most 1 MB). Omit it to read the raw request in the handler (seed uploads). */
  readonly body?: z.ZodType<B>;
  /** "open" skips the access re-check: /api/health and /api/access only. */
  readonly gate?: "access" | "open";
  readonly handler: (input: RouteInput<P, Q, B>) => Promise<Reply | Response>;
};
export type RouteContext = { readonly params: Promise<unknown> };
export type RouteHandler = (request: Request, context: RouteContext) => Promise<Response>;

const STATE_CHANGING_METHODS: ReadonlySet<string> = new Set(["POST", "PUT", "PATCH", "DELETE"]);
/** An incoming x-request-id is echoed only in this shape, so it cannot inject logs or headers (PD-30). */
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

function requestIdOf(request: Request): string {
  const incoming = request.headers.get("x-request-id");
  return incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : newId();
}

/** True when the access gate is off or the request carries a valid access cookie (API.md section 8). */
export async function hasAccess(request: Request): Promise<boolean> {
  const code = getEnv().ACCESS_CODE;
  if (!code) return true;
  return verifyAccessToken(readCookie(request.headers.get("cookie"), ACCESS_COOKIE), code);
}

/** ARCHITECTURE.md section 10.5: with the gate on, /api/* re-verifies the cookie (defence in depth). */
async function assertAccess(request: Request, gate: "access" | "open"): Promise<void> {
  if (gate === "open") return;
  if (!(await hasAccess(request))) throw new UnauthorizedError();
}

/** API.md section 9: a state-changing request whose Origin is present and foreign is refused (403). */
function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!STATE_CHANGING_METHODS.has(request.method) || origin === null) return;
  if (origin !== new URL(request.url).origin) throw new ForbiddenOriginError();
}

/** Capped JSON read and Zod parse, for handlers that check something before the body (R6, R32). */
export async function readJsonBody<S extends z.ZodType>(
  request: Request,
  schema: S,
  maxBytes: number = API_LIMITS.MAX_JSON_BODY_BYTES,
): Promise<z.output<S>> {
  return parseWith(
    schema,
    parseJsonBytes(await readBodyCapped(request, maxBytes, "body_too_large")),
  );
}

async function readInput<P, Q, B>(
  spec: RouteSpec<P, Q, B>,
  request: Request,
  context: RouteContext,
  requestId: string,
): Promise<RouteInput<P, Q, B>> {
  const params = spec.params ? parseWith(spec.params, await context.params) : (undefined as P);
  const searchParams = Object.fromEntries(new URL(request.url).searchParams);
  const query = spec.query ? parseWith(spec.query, searchParams) : (undefined as Q);
  const body = spec.body ? await readJsonBody(request, spec.body) : (undefined as B);
  return { request, requestId, params, query, body };
}

function toHttp(reply: Reply | Response): Response {
  if (reply instanceof Response) return reply;
  const headers = new Headers(reply.headers);
  if (reply.etag) headers.set("etag", reply.etag);
  return Response.json(ok(reply.data), { status: reply.status ?? 200, headers });
}

async function execute<P, Q, B>(
  spec: RouteSpec<P, Q, B>,
  request: Request,
  context: RouteContext,
  requestId: string,
): Promise<Response> {
  try {
    await assertAccess(request, spec.gate ?? "access");
    assertSameOrigin(request);
    return toHttp(await spec.handler(await readInput(spec, request, context, requestId)));
  } catch (error) {
    const { status, body } = toApiError(error);
    if (status >= 500) log.error("api.error", { requestId, code: body.error.code, err: error });
    return Response.json(body, { status });
  }
}

/** Every response: `cache-control: no-store` and the request id (API.md section 1.1). */
function finalize(response: Response, requestId: string): Response {
  const headers = new Headers(response.headers);
  headers.set("cache-control", "no-store");
  headers.set("x-request-id", requestId);
  const { status, statusText } = response;
  return new Response(response.body, { status, statusText, headers });
}

/**
 * Route wrapper (CONVENTIONS.md section 4.2): access re-check, same-origin rule, capped Zod input,
 * the envelope, error mapping and one log line per request. Never calls `connection()` (PD-5): it
 * throws outside a Next.js request scope, and route handlers that read the request are dynamic.
 */
export function withRoute<P = undefined, Q = undefined, B = undefined>(
  spec: RouteSpec<P, Q, B>,
): RouteHandler {
  return async (request, context) => {
    const startedAt = performance.now();
    const requestId = requestIdOf(request);
    const response = finalize(await execute(spec, request, context, requestId), requestId);
    log.info("api.request", {
      requestId,
      method: request.method,
      route: new URL(request.url).pathname,
      status: response.status,
      durationMs: Math.round(performance.now() - startedAt),
    });
    return response;
  };
}
