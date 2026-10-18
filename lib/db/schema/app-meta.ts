import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Key/value store for application metadata (for example, which example scenarios were seeded).
 * Also the smoke table that proves migrations run on both drivers. Row level security is enabled with
 * no policies: Supabase's Data API (anon/authenticated roles) gets nothing, while the server connects as
 * the table owner, which bypasses RLS. Every table follows this pattern (docs/DEPLOYMENT.md section 4).
 */
export const appMeta = pgTable("app_meta", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}).enableRLS();

export type AppMeta = typeof appMeta.$inferSelect;
export type NewAppMeta = typeof appMeta.$inferInsert;
