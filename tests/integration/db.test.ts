import { readFileSync } from "node:fs";
import path from "node:path";

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { MIGRATIONS_FOLDER } from "@/lib/db/paths";
import { appMeta } from "@/lib/db/schema";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";

type Journal = { entries: unknown[] };

const DATA_MODEL_TABLES = [
  "agent_follows",
  "agent_states",
  "agents",
  "app_meta",
  "communities",
  "entities",
  "exposures",
  "facts",
  "interviews",
  "job_events",
  "llm_calls",
  "narratives",
  "posts",
  "reactions",
  "relations",
  "reports",
  "run_events",
  "run_groups",
  "run_rounds",
  "runs",
  "scenarios",
  "seed_documents",
  "worlds",
];

function committedMigrationCount(): number {
  const journalPath = path.join(MIGRATIONS_FOLDER, "meta", "_journal.json");
  return (JSON.parse(readFileSync(journalPath, "utf8")) as Journal).entries.length;
}

describe("test database (in-memory PGlite + committed migrations)", () => {
  let testDb: TestDatabase;

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  afterAll(async () => {
    await testDb?.close();
  });

  it("applies every committed migration", async () => {
    // Act
    const result = (await testDb.db.execute(
      sql`select count(*)::int as count from drizzle.__drizzle_migrations`,
    )) as unknown as { rows: Array<{ count: number }> };

    // Assert
    expect(result.rows[0]?.count).toBe(committedMigrationCount());
  });

  it("creates every table of DATA_MODEL.md section 4 with row level security enabled", async () => {
    const result = (await testDb.db.execute(
      sql`select relname as name, relrowsecurity as rls from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace order by relname`,
    )) as unknown as { rows: Array<{ name: string; rls: boolean }> };

    expect(result.rows.map((row) => row.name)).toEqual(DATA_MODEL_TABLES);
    expect(result.rows.every((row) => row.rls)).toBe(true);
  });

  it("inserts and selects app_meta rows with jsonb values and timestamps", async () => {
    // Arrange
    const value = { seeded: true, examples: ["launch", "pricing"] };

    // Act
    await testDb.db.insert(appMeta).values({ key: "smoke", value });
    const rows = await testDb.db.select().from(appMeta).where(eq(appMeta.key, "smoke"));

    // Assert
    expect(rows).toHaveLength(1);
    expect(rows[0]?.value).toEqual(value);
    expect(rows[0]?.createdAt).toBeInstanceOf(Date);
  });

  it("upserts on the primary key", async () => {
    await testDb.db
      .insert(appMeta)
      .values({ key: "counter", value: 1 })
      .onConflictDoUpdate({ target: appMeta.key, set: { value: 2 } });
    await testDb.db
      .insert(appMeta)
      .values({ key: "counter", value: 1 })
      .onConflictDoUpdate({ target: appMeta.key, set: { value: 2 } });

    const rows = await testDb.db.select().from(appMeta).where(eq(appMeta.key, "counter"));

    expect(rows).toHaveLength(1);
    expect(rows[0]?.value).toBe(2);
  });

  it("gives every test database its own isolated state", async () => {
    const other = await createTestDb();
    try {
      const rows = await other.db.select().from(appMeta);
      expect(rows).toEqual([]);
    } finally {
      await other.close();
    }
  });
});
