import { lookup } from "node:dns/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { pipeline } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

import { INGEST_LIMITS } from "@/lib/config/limits";
import { APP_VERSION } from "@/lib/config/version";
import { LimitExceededError, ValidationError } from "@/lib/utils/errors";
import { createLogger } from "@/lib/utils/logger";

import { isBlockedAddress, isBlockedHostname } from "./ip-policy";
import { parseDocument } from "./parse";

const log = createLogger("ingest/url-fetch");

/** SSRF-guarded GET for URL seeds (ARCHITECTURE.md section 10.2, steps 1-10). */
export interface ResolvedAddress {
  readonly address: string;
  readonly family: 4 | 6;
}
export interface FetchDeps {
  readonly resolve: (hostname: string) => Promise<readonly ResolvedAddress[]>;
  readonly isBlocked: (address: string) => boolean;
  readonly ports: readonly number[] | "any";
  readonly timeoutMs: number;
  readonly maxBytes: number;
  readonly maxRedirects: number;
}
export interface FetchedPage {
  readonly finalUrl: string;
  readonly contentType: string;
  readonly text: string;
  readonly byteLength: number;
  readonly redirects: number;
}
/** A URL seed ready to store: readable text (article only for HTML), title and provenance. */
export interface FetchedSeed {
  readonly title: string | null;
  readonly text: string;
  readonly warnings: readonly string[];
  readonly finalUrl: string;
  readonly contentType: string;
  readonly byteSize: number;
  readonly fetchedAt: Date;
}

const defaultResolve = async (hostname: string): Promise<ResolvedAddress[]> =>
  (await lookup(hostname, { all: true, verbatim: true })).map((a) => ({
    address: a.address,
    family: a.family === 6 ? 6 : 4,
  }));

export const DEFAULT_FETCH_DEPS: FetchDeps = {
  resolve: defaultResolve,
  isBlocked: isBlockedAddress,
  ports: INGEST_LIMITS.urlFetchPorts,
  timeoutMs: INGEST_LIMITS.urlFetchTimeoutMs,
  maxBytes: INGEST_LIMITS.urlFetchMaxBytes,
  maxRedirects: INGEST_LIMITS.urlFetchMaxRedirects,
};

type Refusal = "blocked_address" | "fetch_failed" | "fetch_timeout" | "unsupported_content_type";

/** The refusal users see; the underlying error, if any, stays as `cause` for the server log. */
const refuse = (reason: Refusal, cause?: unknown): ValidationError =>
  new ValidationError(
    "This address can't be fetched.",
    { reason },
    cause === undefined ? undefined : { cause },
  );
const tooLarge = (max: number): LimitExceededError =>
  new LimitExceededError(
    "The page is too large to use as a seed.",
    { reason: "response_too_large", limit: "URL_FETCH_MAX_BYTES", max },
    413,
  );

/** Steps 1-2: scheme, credentials, port and host name. */
export function checkUrl(raw: string | URL, deps: Pick<FetchDeps, "ports">): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ValidationError("Enter a full http:// or https:// address.", {
      reason: "fetch_failed",
    });
  }
  const port = url.port === "" ? (url.protocol === "https:" ? 443 : 80) : Number(url.port);
  const portOk = deps.ports === "any" || deps.ports.includes(port);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || !portOk)
    throw refuse("blocked_address");
  if (isBlockedHostname(url.hostname)) throw refuse("blocked_address");
  return url;
}

/** `promise`, or the deadline's reason once `signal` aborts first (step 8 covers every step). */
function beforeDeadline<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason as Error);
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason as Error);
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

/** Step 3: DNS, under the deadline; a failed lookup is `fetch_failed` with the resolver's error. */
async function resolveHost(
  host: string,
  deps: FetchDeps,
  signal: AbortSignal,
): Promise<readonly ResolvedAddress[]> {
  try {
    return await beforeDeadline(deps.resolve(host), signal);
  } catch (error) {
    if (signal.aborted) throw error;
    throw refuse("fetch_failed", error);
  }
}

/** Steps 3-4: every resolved address must be allowed (mixed records do not pass). */
async function vet(
  url: URL,
  deps: FetchDeps,
  signal: AbortSignal,
): Promise<readonly ResolvedAddress[]> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const literal = /^[\d.]+$|:/.test(host)
    ? [{ address: host, family: host.includes(":") ? 6 : 4 } as const]
    : null;
  const addresses = literal ?? (await resolveHost(host, deps, signal));
  if (addresses.length === 0) throw refuse("fetch_failed");
  if (addresses.some((a) => deps.isBlocked(a.address))) throw refuse("blocked_address");
  return addresses;
}

/**
 * Step 5: connect to the vetted address only, so DNS cannot be rebound between check and use. Every
 * request opens its own connection: a keep-alive pool is keyed by host name, so a pooled socket could
 * serve an address this request never vetted.
 */
function request(
  url: URL,
  address: ResolvedAddress,
  signal: AbortSignal,
): Promise<IncomingMessage> {
  const pinned: LookupFunction = (_host, options, callback) =>
    options.all
      ? callback(null, [{ address: address.address, family: address.family }])
      : callback(null, address.address, address.family);
  const client = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.request(
      url,
      {
        method: "GET",
        agent: false,
        lookup: pinned,
        signal,
        headers: {
          "user-agent": `ParallelWorldSimulator/${APP_VERSION}`,
          accept: "text/html,text/plain;q=0.9,*/*;q=0.1",
          "accept-encoding": "gzip, deflate, br",
        },
      },
      resolve,
    );
    req.on("error", reject);
    req.end();
  });
}

/** The fetch's one deadline (step 8): the signal every step answers to, and when it fires. */
interface Deadline {
  readonly signal: AbortSignal;
  readonly endsAt: number;
}

const deadlineIn = (ms: number): Deadline => ({
  signal: AbortSignal.timeout(ms),
  endsAt: performance.now() + ms,
});

/** One address's attempt: the deadline, or its slice of the time left if that ends sooner. */
interface Attempt {
  readonly signal: AbortSignal;
  /** Ends the slice once headers have arrived, so the body read answers to the deadline alone. */
  readonly disarm: () => void;
}

/**
 * Step 5's slice: the addresses still to try share the time left (urlFetchMinAttemptMs at least),
 * so one address that never answers cannot use up the whole deadline. The slice is a timer that
 * can be disarmed, not AbortSignal.timeout, which would also cut the winning body read short.
 */
function attemptFor(deadline: Deadline, addressesLeft: number): Attempt {
  const remaining = deadline.endsAt - performance.now();
  const slice = Math.max(remaining / addressesLeft, INGEST_LIMITS.urlFetchMinAttemptMs);
  if (slice >= remaining) return { signal: deadline.signal, disarm: () => undefined };
  const sliceOver = new AbortController();
  const timer = setTimeout(
    () => sliceOver.abort(new DOMException("The address did not answer in time.", "TimeoutError")),
    slice,
  );
  return {
    signal: AbortSignal.any([deadline.signal, sliceOver.signal]),
    disarm: () => clearTimeout(timer),
  };
}

/**
 * Step 5 for each vetted address in turn: the first that answers serves the request. An address
 * that fails, or does not answer within its slice, hands over to the next; the deadline ends all.
 */
async function requestAny(
  url: URL,
  addresses: readonly ResolvedAddress[],
  deadline: Deadline,
): Promise<IncomingMessage> {
  let failure: unknown;
  for (const [index, address] of addresses.entries()) {
    const attempt = attemptFor(deadline, addresses.length - index);
    try {
      return await request(url, address, attempt.signal);
    } catch (error) {
      if (deadline.signal.aborted) throw error;
      failure = error;
    } finally {
      attempt.disarm();
    }
  }
  throw refuse("fetch_failed", failure);
}

/** Step 9: cap the body, counting decompressed bytes for gzip, br and deflate. */
async function readBody(response: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const declared = Number(response.headers["content-length"]);
  if (Number.isFinite(declared) && declared > maxBytes) {
    response.destroy();
    throw tooLarge(maxBytes);
  }
  const encoding = String(response.headers["content-encoding"] ?? "").toLowerCase();
  const decoders: Record<string, () => NodeJS.ReadWriteStream> = {
    gzip: createGunzip,
    br: createBrotliDecompress,
    deflate: createInflate,
  };
  const decoder = decoders[encoding];
  // pipeline, not pipe: an aborted or failed response must also fail the decoder (step 8 deadline).
  const body = decoder ? pipeline(response, decoder(), () => undefined) : response;
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of body) {
    total += (chunk as Buffer).length;
    if (total > maxBytes) {
      response.destroy();
      throw tooLarge(maxBytes);
    }
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

/** Step 10, from the headers: the final response must be one of the allowed text types. */
function allowedContentType(response: IncomingMessage): string {
  const header = String(response.headers["content-type"] ?? "");
  const contentType = header.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!(INGEST_LIMITS.urlFetchContentTypes as readonly string[]).includes(contentType))
    throw refuse("unsupported_content_type");
  return contentType;
}

/** The body decoded with the declared charset (UTF-8 when it is missing or unknown). */
function decode(response: IncomingMessage, body: Buffer): string {
  const header = String(response.headers["content-type"] ?? "");
  const charset = /charset=([^;]+)/i.exec(header)?.[1]?.trim().replace(/"/g, "") ?? "utf-8";
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset);
  } catch {
    decoder = new TextDecoder("utf-8");
  }
  return decoder.decode(body);
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

/** Step 7: a redirect target passes the same checks again and never goes from https down to http. */
export function redirectTarget(
  current: URL,
  location: string | undefined,
  deps: Pick<FetchDeps, "ports">,
): URL {
  if (!location) throw refuse("fetch_failed");
  const target = checkUrl(new URL(location, current), deps);
  if (current.protocol === "https:" && target.protocol === "http:") throw refuse("blocked_address");
  return target;
}

function nextUrl(current: URL, response: IncomingMessage, deps: FetchDeps): URL | null {
  if (!REDIRECTS.has(response.statusCode ?? 0)) return null;
  return redirectTarget(current, response.headers.location, deps);
}

const isAbort = (error: unknown): boolean =>
  error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError");

/** Steps 7 and 10 from the headers alone: the redirect to follow, or the type of the body to read. */
function inspect(
  url: URL,
  response: IncomingMessage,
  deps: FetchDeps,
  redirects: number,
): URL | string {
  const target = nextUrl(url, response, deps);
  if (target) {
    if (redirects >= deps.maxRedirects) throw refuse("fetch_failed");
    return target;
  }
  if ((response.statusCode ?? 0) >= 400) throw refuse("fetch_failed");
  return allowedContentType(response);
}

/** `inspect`, destroying the response whenever its body will not be read (never drained). */
function inspectOrDiscard(
  url: URL,
  response: IncomingMessage,
  deps: FetchDeps,
  redirects: number,
): URL | string {
  try {
    const next = inspect(url, response, deps, redirects);
    if (next instanceof URL) response.destroy();
    return next;
  } catch (error) {
    response.destroy();
    throw error;
  }
}

/** Steps 3-10 along the redirect chain; `onUrl` hears every URL requested (for the outcome log). */
async function fetchChain(
  start: URL,
  deps: FetchDeps,
  deadline: Deadline,
  onUrl: (url: URL) => void,
): Promise<FetchedPage> {
  let url = start;
  for (let redirects = 0; ; redirects += 1) {
    onUrl(url);
    const response = await requestAny(url, await vet(url, deps, deadline.signal), deadline);
    const next = inspectOrDiscard(url, response, deps, redirects);
    if (next instanceof URL) {
      url = next;
      continue;
    }
    const body = await readBody(response, deps.maxBytes);
    const text = decode(response, body);
    return {
      finalUrl: url.toString(),
      contentType: next,
      text,
      byteLength: body.length,
      redirects,
    };
  }
}

/** Every failure as a refusal (VALIDATION with a reason, or 413); an unexpected error is its cause. */
function asRefusal(error: unknown, signal: AbortSignal): ValidationError | LimitExceededError {
  if (error instanceof ValidationError || error instanceof LimitExceededError) return error;
  return isAbort(error) || signal.aborted
    ? refuse("fetch_timeout", error)
    : refuse("fetch_failed", error);
}

/** The logged outcome: the refusal reason (step 12 logs host and outcome, never query strings). */
function outcomeOf(refusal: ValidationError | LimitExceededError): string {
  const reason = (refusal.details as { readonly reason?: unknown } | undefined)?.reason;
  return typeof reason === "string" ? reason : refusal.code;
}

/** Fetches a public page for a URL seed; errors are VALIDATION with a reason, or 413 over the cap. */
export async function fetchUrl(
  raw: string,
  overrides: Partial<FetchDeps> = {},
): Promise<FetchedPage> {
  const deps = { ...DEFAULT_FETCH_DEPS, ...overrides };
  const deadline = deadlineIn(deps.timeoutMs);
  let host = URL.canParse(raw) ? new URL(raw).hostname : null;
  try {
    const page = await fetchChain(checkUrl(raw, deps), deps, deadline, (url) => {
      host = url.hostname;
    });
    log.info("url fetch", { host, outcome: "ok" });
    return page;
  } catch (error) {
    const refusal = asRefusal(error, deadline.signal);
    log.warn("url fetch", { host, outcome: outcomeOf(refusal) });
    throw refusal;
  }
}

const PARSE_KIND = { "text/markdown": "markdown", "text/plain": "text" } as const;

/** fetchUrl plus text extraction: HTML and XHTML through Readability, Markdown and text as-is. */
export async function fetchUrlSafely(
  raw: string,
  overrides: Partial<FetchDeps> = {},
): Promise<FetchedSeed> {
  const page = await fetchUrl(raw, overrides);
  const kind = PARSE_KIND[page.contentType as keyof typeof PARSE_KIND] ?? "html";
  const parsed = await parseDocument({ kind, bytes: new TextEncoder().encode(page.text) });
  return {
    ...parsed,
    finalUrl: page.finalUrl,
    contentType: page.contentType,
    byteSize: page.byteLength,
    fetchedAt: new Date(),
  };
}
