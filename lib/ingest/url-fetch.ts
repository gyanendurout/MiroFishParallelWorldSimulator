import { lookup } from "node:dns/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { pipeline } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

import { INGEST_LIMITS } from "@/lib/config/limits";
import { APP_VERSION } from "@/lib/config/version";
import { LimitExceededError, ValidationError } from "@/lib/utils/errors";

import { isBlockedAddress, isBlockedHostname } from "./ip-policy";
import { parseDocument } from "./parse";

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

const refuse = (
  reason: "blocked_address" | "fetch_failed" | "fetch_timeout" | "unsupported_content_type",
): ValidationError => new ValidationError("This address can't be fetched.", { reason });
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

/** Steps 3-4: every resolved address must be allowed (mixed records do not pass). */
async function vet(url: URL, deps: FetchDeps): Promise<ResolvedAddress> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const literal = /^[\d.]+$|:/.test(host)
    ? [{ address: host, family: host.includes(":") ? 6 : 4 } as const]
    : null;
  const addresses = literal ?? (await deps.resolve(host).catch(() => [] as ResolvedAddress[]));
  const [first] = addresses;
  if (!first) throw refuse("fetch_failed");
  if (addresses.some((a) => deps.isBlocked(a.address))) throw refuse("blocked_address");
  return first;
}

/** Step 5: connect to the vetted address only, so DNS cannot be rebound between check and use. */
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

/** Step 10: the final response must be one of the allowed text types; decode with its charset. */
function decode(response: IncomingMessage, body: Buffer): { contentType: string; text: string } {
  const header = String(response.headers["content-type"] ?? "");
  const contentType = header.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!(INGEST_LIMITS.urlFetchContentTypes as readonly string[]).includes(contentType))
    throw refuse("unsupported_content_type");
  const charset = /charset=([^;]+)/i.exec(header)?.[1]?.trim().replace(/"/g, "") ?? "utf-8";
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset);
  } catch {
    decoder = new TextDecoder("utf-8");
  }
  return { contentType, text: decoder.decode(body) };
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

/** Fetches a public page for a URL seed; errors are VALIDATION with a reason, or 413 over the cap. */
export async function fetchUrl(
  raw: string,
  overrides: Partial<FetchDeps> = {},
): Promise<FetchedPage> {
  const deps = { ...DEFAULT_FETCH_DEPS, ...overrides };
  const signal = AbortSignal.timeout(deps.timeoutMs);
  let url = checkUrl(raw, deps);
  try {
    for (let redirects = 0; ; redirects += 1) {
      const response = await request(url, await vet(url, deps), signal);
      const target = nextUrl(url, response, deps);
      if (target) {
        response.resume();
        if (redirects >= deps.maxRedirects) throw refuse("fetch_failed");
        url = target;
        continue;
      }
      if ((response.statusCode ?? 0) >= 400) throw refuse("fetch_failed");
      const body = await readBody(response, deps.maxBytes);
      return {
        finalUrl: url.toString(),
        ...decode(response, body),
        byteLength: body.length,
        redirects,
      };
    }
  } catch (error) {
    if (error instanceof ValidationError || error instanceof LimitExceededError) throw error;
    throw isAbort(error) || signal.aborted ? refuse("fetch_timeout") : refuse("fetch_failed");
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
