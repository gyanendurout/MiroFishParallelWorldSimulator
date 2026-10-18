import { readLogLevel, type LogLevel } from "@/lib/config/env";
import { nodeEnv } from "@/lib/config/runtime";
import { APP_VERSION } from "@/lib/config/version";

/**
 * Structured server logger (CONVENTIONS.md section 12, ARCHITECTURE.md sections 10.8 and 11): one JSON
 * line per event, `{ ts, level, scope, msg, env, version, ...fields }`, filtered by LOG_LEVEL. debug
 * and info go to stdout (console.log), warn and error to stderr (console.error); this is the only
 * module that may use the console. Fields are copied the way JSON.stringify sees them, sensitive
 * values become "[redacted]", a field named like a head key is written as `field_<name>`, and
 * logging never throws.
 */

export type LogFields = Readonly<Record<string, unknown>>;

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
}

const SEVERITY: Readonly<Record<LogLevel, number>> = { debug: 10, info: 20, warn: 30, error: 40 };
/** ARCHITECTURE.md section 10.8, matched anywhere in the key; `token` is checked separately. */
const SENSITIVE_KEY_PATTERN = /key|secret|password|authorization|cookie/i;
const TOKEN_KEY_PATTERN = /token/i;
/** Numeric usage counts such as `inputTokens` or `output_tokens` are metrics, not credentials. */
const TOKEN_COUNT_KEY_PATTERN = /tokens$/i;
/** Model text, matched as the whole key ignoring case (so `promptVersion` stays). */
const SENSITIVE_KEY_NAMES: ReadonlySet<string> = new Set([
  "prompt",
  "completion",
  "prompttext",
  "completiontext",
]);
const HEAD_KEYS: ReadonlySet<string> = new Set(["ts", "level", "scope", "msg", "env", "version"]);
const REDACTED = "[redacted]";
/** Nesting beyond this is cut, which also ends cyclic objects and cause chains. */
const MAX_DEPTH = 8;

type JsonConvertible = { toJSON(): unknown };

function isSensitive(key: string, value: unknown): boolean {
  // Flags and absent values reveal nothing (health reports `keyConfigured: true`), so they stay.
  if (typeof value === "boolean" || value === null || value === undefined) return false;
  if (SENSITIVE_KEY_PATTERN.test(key) || SENSITIVE_KEY_NAMES.has(key.toLowerCase())) return true;
  const isTokenCount = typeof value === "number" && TOKEN_COUNT_KEY_PATTERN.test(key);
  return TOKEN_KEY_PATTERN.test(key) && !isTokenCount;
}

function isJsonConvertible(value: object): value is JsonConvertible {
  return typeof (value as Partial<JsonConvertible>).toJSON === "function";
}

/** The parts of an error worth logging; other own properties (headers, configs) are not copied. */
function errorFields(error: Error): Record<string, unknown> {
  const code = "code" in error ? error.code : undefined;
  return {
    name: error.name,
    message: error.message,
    ...(typeof code === "string" || typeof code === "number" ? { code } : {}),
    ...(error.stack ? { stack: error.stack } : {}),
    ...(error.cause === undefined ? {} : { cause: error.cause }),
  };
}

/** Origin and path only: no credentials, query string or hash. */
function urlWithoutQuery(url: URL): string {
  return `${url.protocol}//${url.host}${url.pathname}`;
}

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH) return "[truncated]";
  if (typeof value === "bigint") return value.toString();
  if (typeof value !== "object" || value === null) return value;
  return sanitizeObject(value, depth);
}

/** An object as JSON.stringify sees it, except values that would leak (URL) or bloat (binary). */
function sanitizeObject(value: object, depth: number): unknown {
  if (value instanceof Error) return sanitizeEntries(errorFields(value), depth);
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (value instanceof URL) return urlWithoutQuery(value);
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
    return { type: value.constructor.name, byteLength: value.byteLength };
  }
  if (Array.isArray(value)) return value.map((item: unknown) => sanitizeValue(item, depth + 1));
  if (isJsonConvertible(value)) return sanitizeValue(value.toJSON(), depth + 1);
  return sanitizeEntries(value, depth);
}

/** Own enumerable fields of plain objects and class instances alike; sensitive values redacted. */
function sanitizeEntries(value: object, depth: number): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).map(([key, item]: [string, unknown]) => [
      key,
      isSensitive(key, item) ? REDACTED : sanitizeValue(item, depth + 1),
    ]),
  );
}

/** A copy of `fields` with sensitive values replaced by "[redacted]" at any depth. May throw. */
export function redact(fields: LogFields): Record<string, unknown> {
  return sanitizeEntries(fields, 0);
}

function toJsonLine(head: LogFields, fields: LogFields | undefined): string {
  try {
    // A field named like a head key is kept as `field_<name>`, so it never overwrites the head.
    const extra = Object.entries(fields ? redact(fields) : {}).map(([key, value]) => [
      HEAD_KEYS.has(key) ? `field_${key}` : key,
      value,
    ]);
    return JSON.stringify({ ...head, ...Object.fromEntries(extra) });
  } catch {
    // A hostile value (throwing getter, revoked proxy, failing toJSON) must not lose the event.
    return JSON.stringify({ ...head, logError: "fields could not be serialised" });
  }
}

function write(level: LogLevel, scope: string, msg: string, fields?: LogFields): void {
  if (SEVERITY[level] < SEVERITY[readLogLevel()]) return;
  const head = {
    ts: new Date().toISOString(),
    level,
    scope,
    msg,
    env: nodeEnv(),
    version: APP_VERSION,
  };
  const line = toJsonLine(head, fields);
  if (level === "warn" || level === "error") console.error(line);
  else console.log(line);
}

/** A logger whose lines carry `scope` (a module or route, for example "api/health"). */
export function createLogger(scope: string): Logger {
  return Object.freeze({
    debug: (msg: string, fields?: LogFields) => write("debug", scope, msg, fields),
    info: (msg: string, fields?: LogFields) => write("info", scope, msg, fields),
    warn: (msg: string, fields?: LogFields) => write("warn", scope, msg, fields),
    error: (msg: string, fields?: LogFields) => write("error", scope, msg, fields),
  });
}

/** Process-wide logger for code without a narrower scope. */
export const logger: Logger = createLogger("app");
