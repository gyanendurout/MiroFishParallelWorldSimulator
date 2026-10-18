import { mkdir } from "node:fs/promises";

import { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { getEnv, type Env } from "@/lib/config/env";

import { MIGRATIONS_FOLDER, onDiskPath } from "./paths";
import * as schema from "./schema";

/**
 * Database access for both drivers (DESIGN.md section 2.6):
 * - `pglite`: embedded Postgres (WASM) stored in PGLITE_DIR, migrated automatically on first use.
 *   Zero-setup local development, demos and tests. One process per data directory.
 * - `postgres`: Supabase through postgres.js on the transaction pooler (port 6543). Migrations are
 *   applied at deploy time by `pnpm db:migrate` over DIRECT_URL, never at request time.
 */

export type Schema = typeof schema;
/** Driver-agnostic Drizzle database: both drivers share the pg-core query builder. */
export type Database = PgDatabase<PgQueryResultHKT, Schema>;
/** A transaction handle; it is also a `Database`, so repository functions accept either. */
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Shared by both drivers and lib/db/test-db.ts: snake_case columns from camelCase properties. */
export const DRIZZLE_OPTIONS = { schema, casing: "snake_case" } as const;

export type DatabaseConfig =
  | { readonly driver: "pglite"; readonly dataDir: string }
  | { readonly driver: "postgres"; readonly url: string };

export interface DatabaseHandle {
  readonly driver: DatabaseConfig["driver"];
  readonly db: Database;
  close(): Promise<void>;
}

/** Connections per server instance; Fluid compute shares one instance across concurrent requests. */
const POSTGRES_POOL_MAX = 5;

export function databaseConfigFromEnv(env: Env): DatabaseConfig {
  return env.DATABASE_DRIVER === "postgres"
    ? { driver: "postgres", url: env.DATABASE_URL }
    : { driver: "pglite", dataDir: env.PGLITE_DIR };
}

async function createPgliteDatabase(dataDir: string): Promise<DatabaseHandle> {
  // PGlite creates only the last folder of an on-disk directory (plain or file://), so create the
  // parents here; memory:// and other stores are not filesystem paths.
  const diskPath = onDiskPath(dataDir);
  if (diskPath) await mkdir(diskPath, { recursive: true });

  // PGlite.create resolves once the WASM instance is ready; closing a still-booting instance can hang,
  // and a migration can fail before its first query (for example, a missing meta/_journal.json).
  const client = await PGlite.create(dataDir);
  const db = drizzlePglite({ client, ...DRIZZLE_OPTIONS });
  try {
    await migratePglite(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } catch (error) {
    await client.close().catch(() => undefined); // keep the migration error, not a close error
    throw new Error(`PGlite migration failed for "${dataDir}"`, { cause: error });
  }
  return { driver: "pglite", db, close: () => client.close() };
}

function createPostgresDatabase(url: string): DatabaseHandle {
  // The transaction pooler does not support prepared statements. postgres.js connects lazily.
  const client = postgres(url, { prepare: false, max: POSTGRES_POOL_MAX });
  const db = drizzlePostgres({ client, ...DRIZZLE_OPTIONS });
  return { driver: "postgres", db, close: () => client.end() };
}

/** Creates a new, independent database handle. Prefer `getDb()` in application code. */
export async function createDatabase(config: DatabaseConfig): Promise<DatabaseHandle> {
  return config.driver === "pglite"
    ? createPgliteDatabase(config.dataDir)
    : createPostgresDatabase(config.url);
}

// Cached on globalThis so `next dev` hot reloads reuse the open PGlite directory instead of opening it twice.
const DATABASE_KEY = Symbol.for("pws.database");
type DatabaseGlobal = typeof globalThis & { [DATABASE_KEY]?: Promise<DatabaseHandle> };
const store = globalThis as DatabaseGlobal;

/** The process-wide database handle, created (and, for PGlite, migrated) on first use. */
export function getDatabase(): Promise<DatabaseHandle> {
  const existing = store[DATABASE_KEY];
  if (existing) return existing;

  // Promise.resolve().then: an invalid environment rejects the promise instead of throwing synchronously.
  const pending = Promise.resolve()
    .then(() => createDatabase(databaseConfigFromEnv(getEnv())))
    .catch((error: unknown) => {
      // Do not cache failures: the next call retries.
      if (store[DATABASE_KEY] === pending) delete store[DATABASE_KEY];
      throw error;
    });
  store[DATABASE_KEY] = pending;
  return pending;
}

export async function getDb(): Promise<Database> {
  return (await getDatabase()).db;
}

/** Closes the process-wide handle, if any (scripts, tests, graceful shutdown). */
export async function closeDatabase(): Promise<void> {
  const pending = store[DATABASE_KEY];
  delete store[DATABASE_KEY];
  if (!pending) return;
  const handle = await pending.catch(() => undefined);
  await handle?.close();
}
