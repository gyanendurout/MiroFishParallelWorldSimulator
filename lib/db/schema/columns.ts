import { sql, type SQLWrapper } from "drizzle-orm";
import { check, numeric, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { newId } from "@/lib/utils/ids";

/** Column builders shared by every table (DATA_MODEL.md sections 1 and 10). */
export const id = () => uuid().primaryKey().$defaultFn(newId);
/**
 * Every wall-clock column is timestamptz(3): millisecond precision matches JS Date, so values written
 * by `now()` round-trip exactly and keyset cursors (`updated_at`, `id`) never skip a row.
 */
export const timestampMs = () => timestamp({ withTimezone: true, precision: 3 });
export const createdAt = () => timestampMs().notNull().defaultNow();
export const updatedAt = () =>
  timestampMs()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
/** USD as numeric(12,6); Drizzle maps it to a JS number (values stay far below 2^53). */
export const usd = () => numeric({ precision: 12, scale: 6, mode: "number" }).notNull().default(0);
/**
 * `<table>_cost_ck` on every `cost_usd`: spend is never negative and never NaN. A numeric NaN sorts
 * above every number, so `>= 0` alone would admit it; numeric(12,6) already refuses infinities.
 */
export const costCheck = (table: string, costUsd: SQLWrapper) =>
  check(`${table}_cost_ck`, sql`${costUsd} >= 0 and ${costUsd} <> 'NaN'::numeric`);
export const textList = () =>
  text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`);
export const uuidList = () =>
  uuid()
    .array()
    .notNull()
    .default(sql`'{}'::uuid[]`);
