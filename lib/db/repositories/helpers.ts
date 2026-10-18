import { sql, type SQL } from "drizzle-orm";
import type { PgTable, PgUpdateSetSource } from "drizzle-orm/pg-core";
import type { z } from "zod";

import { InternalError, NotFoundError, ValidationError } from "@/lib/utils/errors";

/**
 * JSONB is validated at the repository boundary (CONVENTIONS.md section 5; which columns are checked
 * on read, on write or both is listed in DATA_MODEL.md section 1.1). A write that fails its strict
 * schema is the caller's input error (VALIDATION, 400).
 */
export function parseForWrite<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const issues = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    message: issue.message,
    code: issue.code,
  }));
  throw new ValidationError(
    "The data to store does not match its schema.",
    { issues },
    {
      cause: parsed.error,
    },
  );
}

/** Reads are parsed again so corrupt rows surface as INTERNAL instead of reaching callers. */
export function parseJson<T>(schema: z.ZodType<T>, value: unknown, where: string): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  // The Zod issues stay in the cause (server log); the client sees INTERNAL with a reason only.
  throw new InternalError(
    `Stored ${where} does not match its schema.`,
    { cause: parsed.error },
    500,
    {
      reason: "corrupt_row",
    },
  );
}

export function parseOptional<T>(schema: z.ZodType<T>, value: unknown, where: string): T | null {
  return value === null || value === undefined ? null : parseJson(schema, value, where);
}

export function firstOrThrow<T>(rows: readonly T[], what: string): T {
  const [first] = rows;
  if (first === undefined) throw new NotFoundError(what);
  return first;
}

/** Bulk statements are split so no single INSERT exceeds the Postgres parameter limit. */
export function chunk<T>(items: readonly T[], size = 500): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );
}

const snake = (key: string): string => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/**
 * `SET col = excluded.col` for an upsert (keys are camelCase table properties; the client maps them to
 * snake_case, see DRIZZLE_OPTIONS). Keys are code constants, never user input.
 */
export function excludedSet<T extends PgTable>(
  _table: T,
  keys: readonly (keyof T["$inferInsert"] & string)[],
): PgUpdateSetSource<T> {
  const entries = keys.map((key) => [key, sql.raw(`excluded."${snake(key)}"`)] as const);
  return Object.fromEntries(entries) as Record<string, SQL> as PgUpdateSetSource<T>;
}

/**
 * A spend delta (USD or call count) is finite and non-negative: a NaN in numeric(12,6) would make
 * every cap comparison false. The `<table>_cost_ck` checks refuse the same values in the database.
 */
export function assertSpend(value: number, what: string): void {
  if (Number.isFinite(value) && value >= 0) return;
  throw new ValidationError(`The ${what} must be a finite, non-negative number.`, {
    reason: "invalid_amount",
    field: what,
  });
}

/** A count delta (calls, rows) is a non-negative whole number: integer columns refuse fractions. */
export function assertCount(value: number, what: string): void {
  if (Number.isInteger(value) && value >= 0) return;
  throw new ValidationError(`The ${what} must be a non-negative whole number.`, {
    reason: "invalid_amount",
    field: what,
  });
}
