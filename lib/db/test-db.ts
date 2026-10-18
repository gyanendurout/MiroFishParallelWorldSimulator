import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { DRIZZLE_OPTIONS, type Database } from "./client";
import { MIGRATIONS_FOLDER } from "./paths";

export interface TestDatabase {
  readonly db: Database;
  readonly client: PGlite;
  /** Empties every table (TRUNCATE ... RESTART IDENTITY CASCADE) and keeps the migrations. */
  reset(): Promise<void>;
  close(): Promise<void>;
}

async function truncateAll(client: PGlite): Promise<void> {
  const { rows } = await client.query<{ tablename: string }>(
    "select tablename from pg_tables where schemaname = 'public'",
  );
  if (rows.length === 0) return;
  const names = rows.map((row) => `"${row.tablename}"`).join(", ");
  await client.exec(`truncate table ${names} restart identity cascade`);
}

/**
 * Fresh in-memory PGlite database with the committed migrations applied: the same SQL that
 * production runs (DATA_MODEL.md section 10.1). One per test file: `beforeAll(createTestDb)`,
 * `afterEach(reset)`, `afterAll(close)`.
 */
export async function createTestDb(): Promise<TestDatabase> {
  const client = await PGlite.create("memory://");
  const db = drizzle({ client, ...DRIZZLE_OPTIONS });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return { db, client, reset: () => truncateAll(client), close: () => client.close() };
}

/** create, run `fn`, always close. */
export async function withTestDb<T>(fn: (testDb: TestDatabase) => Promise<T>): Promise<T> {
  const testDb = await createTestDb();
  try {
    return await fn(testDb);
  } finally {
    await testDb.close();
  }
}
