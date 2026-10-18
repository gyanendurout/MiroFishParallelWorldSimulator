import { readLogLevel, type LogLevel } from "@/lib/config/env";

/**
 * Structured server logger (CONVENTIONS.md section 12, ARCHITECTURE.md sections 10.8 and 11): one JSON
 * line per event, `{ ts, level, scope, msg, ...fields }`, filtered by LOG_LEVEL. debug and info go to
 * stdout (console.log), warn and error to stderr (console.error). This is the only module that may use
 * the console. Sensitive keys are dropped before anything is written.
 */

export type LogFields = Readonly<Record<string, unknown>>;

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
}

const SEVERITY: Readonly<Record<LogLevel, number>> = { debug: 10, info: 20, warn: 30, error: 40 };
/** ARCHITECTURE.md section 10.8, matched anywhere in the key. */
const SENSITIVE_KEY_PATTERN = /key|secret|token|password|authorization|cookie/i;
/** Model text, matched as the whole key (so `promptVersion` stays). */
const SENSITIVE_KEY_NAMES: ReadonlySet<string> = new Set(["prompt", "completion"]);
const RESERVED_KEYS: ReadonlySet<string> = new Set(["ts", "level", "scope", "msg"]);
/** Nesting beyond this is cut, which also ends cyclic cause chains. */
const MAX_DEPTH = 8;

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key) || SENSITIVE_KEY_NAMES.has(key.toLowerCase());
}

function isPlainObject(value: unknown): value is Readonly<Record<string, unknown>> {
  if (typeof value !== "object" || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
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

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH) return "[truncated]";
  if (value instanceof Error) return sanitizeRecord(errorFields(value), depth);
  if (Array.isArray(value)) return value.map((item: unknown) => sanitizeValue(item, depth + 1));
  if (isPlainObject(value)) return sanitizeRecord(value, depth);
  return typeof value === "bigint" ? value.toString() : value;
}

function sanitizeRecord(
  record: Readonly<Record<string, unknown>>,
  depth: number,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record)
      .filter(([key]) => !isSensitiveKey(key))
      .map(([key, value]) => [key, sanitizeValue(value, depth + 1)]),
  );
}

/** A copy of `fields` without sensitive keys at any depth, with errors reduced to plain objects. */
export function redact(fields: LogFields): Record<string, unknown> {
  return sanitizeRecord(fields, 0);
}

function toJsonLine(head: LogFields, fields: LogFields | undefined): string {
  const extra = Object.entries(fields ? redact(fields) : {}).filter(
    ([key]) => !RESERVED_KEYS.has(key),
  );
  try {
    return JSON.stringify({ ...head, ...Object.fromEntries(extra) });
  } catch {
    // A value JSON cannot encode (for example a cyclic class instance) must not lose the event.
    return JSON.stringify({ ...head, logError: "fields could not be serialised" });
  }
}

function write(level: LogLevel, scope: string, msg: string, fields?: LogFields): void {
  if (SEVERITY[level] < SEVERITY[readLogLevel()]) return;
  const line = toJsonLine({ ts: new Date().toISOString(), level, scope, msg }, fields);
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
