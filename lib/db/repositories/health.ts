import { readFile } from "node:fs/promises";
import path from "node:path";

import { count } from "drizzle-orm";
import { bigint, pgSchema, serial, text } from "drizzle-orm/pg-core";

import type { Database } from "../client";
import { MIGRATIONS_FOLDER } from "../paths";

/**
 * Drizzle's bookkeeping table, written by both migrators (PGlite on first use, postgres-js in
 * `pnpm db:migrate`). It lives outside the app schema: drizzle.config.ts reads lib/db/schema only.
 */
const drizzleMigrations = pgSchema("drizzle").table("__drizzle_migrations", {
  id: serial("id").primaryKey(),
  hash: text("hash").notNull(),
  createdAt: bigint("created_at", { mode: "number" }),
});

export type DatabaseHealth = {
  readonly latencyMs: number;
  readonly applied: number;
  readonly latest: string | null;
  readonly pending: number;
};

async function journalTags(): Promise<readonly string[]> {
  const raw = await readFile(path.join(MIGRATIONS_FOLDER, "meta", "_journal.json"), "utf8");
  const journal = JSON.parse(raw) as { readonly entries: readonly { readonly tag: string }[] };
  return journal.entries.map((entry) => entry.tag);
}

/**
 * One query (its round trip is the latency) plus the committed journal: migrations applied, the
 * latest applied tag and how many committed migrations are still pending (API.md section 4.2).
 */
export async function checkDatabase(db: Database): Promise<DatabaseHealth> {
  const startedAt = performance.now();
  const [row] = await db.select({ applied: count() }).from(drizzleMigrations);
  const latencyMs = Math.round(performance.now() - startedAt);
  const tags = await journalTags();
  const applied = row?.applied ?? 0;
  return {
    latencyMs,
    applied,
    latest: tags[applied - 1] ?? null,
    pending: Math.max(0, tags.length - applied),
  };
}
