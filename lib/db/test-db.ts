import { createDatabase, type Database } from "./client";

export interface TestDatabase {
  readonly db: Database;
  close(): Promise<void>;
}

/**
 * Fresh in-memory PGlite database with the committed migrations applied: the same SQL that
 * production runs. Each call is fully isolated; close it in `afterAll`/`afterEach`.
 */
export async function createTestDb(): Promise<TestDatabase> {
  const { db, close } = await createDatabase({ driver: "pglite", dataDir: "memory://" });
  return { db, close };
}
