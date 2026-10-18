import { sql, type SQL } from "drizzle-orm";
import type { PgTable, PgUpdateSetSource } from "drizzle-orm/pg-core";
import type { z } from "zod";

import { InternalError, NotFoundError } from "@/lib/utils/errors";

/**
 * JSONB is validated at the repository boundary (CONVENTIONS.md section 5): writes are parsed with
 * the strict schema before they reach SQL, reads are parsed again so corrupt rows surface as INTERNAL.
 */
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
