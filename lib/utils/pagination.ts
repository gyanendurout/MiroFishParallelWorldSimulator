import { z } from "zod";

import { ValidationError } from "./errors";

export const PAGE_LIMIT_DEFAULT = 50;
export const PAGE_LIMIT_MAX = 200;
/** `limit` query parameter (API.md section 1.3): default 50, 1..200, anything else 400. */
export const LimitParam = z.coerce
  .number()
  .int()
  .min(1)
  .max(PAGE_LIMIT_MAX)
  .default(PAGE_LIMIT_DEFAULT);

/** [sort value, id] of the last row of a page; the order is always tie-broken by id or seq. */
export type CursorKey = readonly [string | number, string];
export type Page<T> = { readonly items: readonly T[]; readonly nextCursor: string | null };

const CURSOR_VERSION = 1;

export function encodeCursor(key: CursorKey): string {
  return Buffer.from(JSON.stringify({ v: CURSOR_VERSION, k: key }), "utf8").toString("base64url");
}

/** Cursor JSON as a Zod input: text that is not JSON fails the cursor schema below. */
function jsonOrNull(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null; // decodeCursor turns this into VALIDATION bad_cursor
  }
}

/** Opaque cursor → key. Malformed, wrong-version or foreign (other key shape) cursors are `bad_cursor`. */
export function decodeCursor<K extends CursorKey>(cursor: string, key: z.ZodType<K>): K {
  const json = jsonOrNull(Buffer.from(cursor, "base64url").toString("utf8"));
  const parsed = z.object({ v: z.literal(CURSOR_VERSION), k: key }).safeParse(json);
  if (parsed.success) return parsed.data.k;
  throw new ValidationError("This page link is no longer valid. Start again from the first page.", {
    reason: "bad_cursor",
  });
}

/** `rows` were fetched with `limit + 1`: the extra row only signals that another page exists. */
export function toPage<R, T>(
  rows: readonly R[],
  limit: number,
  keyOf: (row: R) => CursorKey,
  map: (row: R) => T,
): Page<T> {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const hasMore = rows.length > limit && last !== undefined;
  return { items: items.map(map), nextCursor: hasMore ? encodeCursor(keyOf(last)) : null };
}
