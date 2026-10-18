import { sql } from "drizzle-orm";
import { numeric, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { newId } from "@/lib/utils/ids";

/** Column builders shared by every table (DATA_MODEL.md sections 1 and 10). */
export const id = () => uuid().primaryKey().$defaultFn(newId);
export const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
export const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
export const optionalTimestamp = () => timestamp({ withTimezone: true });
/** USD as numeric(12,6); Drizzle maps it to a JS number (values stay far below 2^53). */
export const usd = () => numeric({ precision: 12, scale: 6, mode: "number" }).notNull().default(0);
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
