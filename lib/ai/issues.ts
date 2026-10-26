import { NoObjectGeneratedError, NoOutputGeneratedError } from "ai";
import { ZodError, z } from "zod";

import { NormalizationError, truncate } from "@/lib/engine/schemas/normalize";
import { createLogger } from "@/lib/utils/logger";

/**
 * Issue lines of an invalid reply and the warning sink of structuredCall (ENGINE.md section 0.2).
 * The repair prompt may quote the reply back to the model; warning events (API.md section 5.2)
 * never carry the reply's text.
 */
export type AiWarningCode =
  | "llm.backoff"
  | "llm.schema_repair"
  | "llm.fallback"
  | "llm.unknown_price"
  | "llm.ledger_write_failed";
/** A returned promise (a job-event write) is awaited by isolatedWarnings before the call returns. */
export type AiWarningSink = (code: AiWarningCode, data: Record<string, unknown>) => void;

export const MAX_ISSUES = 5;
export const ISSUE_MAX_CHARS = 300;
/** How far `cause` chains are followed to find the ZodError behind an AI SDK parse failure. */
const MAX_CAUSE_DEPTH = 4;
export const EMPTY_REPLY_ISSUE = "the reply was empty or stopped before any JSON";
export const NOT_JSON_ISSUE = "the reply was not valid JSON";
const NOT_NORMALISED_ISSUE = "the reply could not be normalised";
/** Zod's own message for this code lists the reply's keys. */
const UNRECOGNIZED_KEYS_ISSUE = "unrecognized keys";
/** Stands for a path segment no schema declares: a record key, which the reply chose. */
const MASKED_SEGMENT = "*";

const log = createLogger("ai.structured");

/** `String` keeps a symbol path segment printable (`join` would throw on it). */
const zodIssueLines = (error: ZodError): string[] =>
  error.issues
    .slice(0, MAX_ISSUES)
    .map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`);

/** Issues for the repair prompt; a parse failure's message may quote the reply, which is fine there. */
export function repairIssuesOf(error: unknown): string[] | null {
  if (error instanceof NormalizationError) return [...error.issues];
  if (error instanceof ZodError) return zodIssueLines(error);
  if (NoObjectGeneratedError.isInstance(error))
    return [
      error.cause instanceof Error
        ? truncate(error.cause.message, ISSUE_MAX_CHARS)
        : NOT_JSON_ISSUE,
    ];
  if (NoOutputGeneratedError.isInstance(error)) return [EMPTY_REPLY_ISSUE];
  return null;
}

/** The ZodError behind a failure, following `cause` (the AI SDK wraps it in TypeValidationError). */
function zodErrorIn(error: unknown, depth = 0): ZodError | null {
  if (error instanceof ZodError) return error;
  if (depth >= MAX_CAUSE_DEPTH || !(error instanceof Error)) return null;
  return zodErrorIn(error.cause, depth + 1);
}

const isPlainObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;

/** Definition entries that hold values, never schemas; reading `defaultValue` would run a default factory. */
const VALUE_ENTRIES: ReadonlySet<string> = new Set(["defaultValue"]);
/** Bounds the walk: a getter that builds a fresh schema on every read would never end it. */
const MAX_SCHEMA_NODES = 2_000;

/** The schemas a schema's definition refers to: fields, elements, options, inner, key and value types. */
function childSchemas(schema: z.ZodType): z.ZodType[] {
  const entries: unknown[] = Object.keys(schema.def)
    .filter((key) => !VALUE_ENTRIES.has(key))
    .map((key): unknown => Reflect.get(schema.def, key));
  return entries
    .flatMap((value): unknown[] =>
      Array.isArray(value) ? value : isPlainObject(value) ? Object.values(value) : [value],
    )
    .filter((value): value is z.ZodType => value instanceof z.ZodType);
}

/**
 * Every object key the schemas declare, at any depth, over at most MAX_SCHEMA_NODES schemas. Record
 * keys are the reply's own and never declared; so are the keys of a lazy schema not yet resolved.
 */
export function declaredKeys(schemas: readonly z.ZodType[]): ReadonlySet<string> {
  const keys = new Set<string>();
  const seen = new Set<z.ZodType>();
  const pending = [...schemas];
  for (let schema = pending.pop(); schema !== undefined; schema = pending.pop()) {
    if (seen.has(schema)) continue;
    if (seen.size >= MAX_SCHEMA_NODES) break;
    seen.add(schema);
    if (schema instanceof z.ZodObject) Object.keys(schema.shape).forEach((key) => keys.add(key));
    pending.push(...childSchemas(schema));
  }
  return keys;
}

/** A schema the walk cannot read (a throwing getter) masks every key: warning lines never fail a call. */
function declaredKeysOrNone(schemas: readonly z.ZodType[]): ReadonlySet<string> {
  try {
    return declaredKeys(schemas);
  } catch (error) {
    log.warn("llm.issue_keys_unreadable", { error });
    return new Set();
  }
}

const maskedSegment = (segment: PropertyKey, declared: ReadonlySet<string>): string =>
  typeof segment === "number" || (typeof segment === "string" && declared.has(segment))
    ? String(segment)
    : MASKED_SEGMENT;

/** `path: message`, with undeclared path segments masked and the line cut to ISSUE_MAX_CHARS. */
function eventIssueLines(error: ZodError, declared: ReadonlySet<string>): string[] {
  return error.issues.slice(0, MAX_ISSUES).map((issue) => {
    const path = issue.path.map((segment) => maskedSegment(segment, declared)).join(".");
    const message = issue.code === "unrecognized_keys" ? UNRECOGNIZED_KEYS_ISSUE : issue.message;
    return truncate(`${path || "(root)"}: ${message}`, ISSUE_MAX_CHARS);
  });
}

/**
 * Issues for warning events (API.md section 5.2): Zod issue paths and messages of the call's
 * schemas only, else a fixed description; never an error message (the AI SDK's parse errors quote
 * the reply: `Value:`, `Text:`). A key the reply chose (a record key) is masked as `*`.
 */
export function eventIssuesOf(error: unknown, schemas: readonly z.ZodType[]): string[] {
  const zod = zodErrorIn(error);
  if (zod) return eventIssueLines(zod, declaredKeysOrNone(schemas));
  if (error instanceof NormalizationError) return [NOT_NORMALISED_ISSUE];
  if (NoOutputGeneratedError.isInstance(error)) return [EMPTY_REPLY_ISSUE];
  return [NOT_JSON_ISSUE];
}

const warningSinkFailed = (code: AiWarningCode, error: unknown): void =>
  log.error("llm.warning_sink_failed", { code, error });

/** A call's isolated sink plus `flush`, which waits for every sink promise still in flight. */
export interface IsolatedWarnings {
  readonly sink: AiWarningSink;
  readonly flush: () => Promise<void>;
}

/**
 * Warnings never change a call's outcome: a sink that throws, or whose promise or other thenable
 * rejects, is logged and ignored. Promise.resolve adopts a thenable (a lazy query builder runs only
 * once something subscribes), so its rejection is caught too. Pending sink promises are tracked so
 * the call can flush them before it returns (a ledger-failure charge must land inside the step).
 */
export function isolatedWarnings(sink: AiWarningSink | undefined): IsolatedWarnings {
  const pending = new Set<Promise<void>>();
  const track = (promise: Promise<void>): void => {
    pending.add(promise);
    void promise.then(() => pending.delete(promise));
  };
  return {
    sink: (code, data) => {
      try {
        track(
          Promise.resolve(sink?.(code, data)).then(
            () => undefined,
            (error: unknown) => warningSinkFailed(code, error),
          ),
        );
      } catch (error) {
        warningSinkFailed(code, error);
      }
    },
    flush: async () => {
      while (pending.size > 0) await Promise.all([...pending]);
    },
  };
}
