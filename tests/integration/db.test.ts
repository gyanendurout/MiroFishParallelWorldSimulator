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
  "kg_chunk_extractions",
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

/**
 * The only foreign keys that lead no index (DATA_MODEL.md section 1): set-null cross-links on tables
 * with a handful of rows per scenario. Every other foreign key column leads an index (T1.7).
 */
const UNINDEXED_FOREIGN_KEYS = [
  "run_events.author_agent_id",
  "run_groups.cloned_from_id",
  "worlds.parent_world_id",
];

const DESCENDING_INDEXES = [
  "entities_salience_idx",
  "exposures_agent_idx",
  "facts_salience_idx",
  "interviews_group_idx",
  "llm_calls_created_idx",
  "llm_calls_real_created_idx",
  "posts_run_seq_idx",
  "reports_scenario_idx",
  "run_groups_scenario_idx",
  "scenarios_updated_idx",
  "worlds_scenario_idx",
];

const COST_TABLES = [
  "interviews",
  "llm_calls",
  "reports",
  "run_groups",
  "run_rounds",
  "runs",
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

  it("stores every domain timestamp with millisecond precision, so JS Dates round-trip", async () => {
    const { rows } = await testDb.client.query<{ name: string; precision: number }>(
      `select table_name || '.' || column_name as name, datetime_precision as precision
       from information_schema.columns
       where table_schema = 'public' and data_type = 'timestamp with time zone'
         and table_name <> 'app_meta'`,
    );

    expect(rows.length).toBeGreaterThanOrEqual(40);
    expect(rows.filter((row) => row.precision !== 3)).toEqual([]);
  });

  it("declares descending index keys NULLS FIRST, so ORDER BY ... DESC can use them", async () => {
    const { rows } = await testDb.client.query<{ name: string; definition: string }>(
      `select indexname as name, indexdef as definition from pg_indexes
       where schemaname = 'public' and indexdef like '% DESC%'`,
    );

    expect(rows.map((row) => row.name).toSorted()).toEqual(DESCENDING_INDEXES);
    expect(rows.filter((row) => row.definition.includes("NULLS LAST"))).toEqual([]);
  });

  it("leads an index with every foreign key column except the documented set-null links", async () => {
    // Arrange: every single-column foreign key, and the leading column of every index.
    const { rows: foreignKeys } = await testDb.client.query<{ key: string }>(
      `select t.relname || '.' || a.attname as key from pg_constraint c
       join pg_class t on t.oid = c.conrelid
       join pg_attribute a on a.attrelid = t.oid and a.attnum = c.conkey[1]
       where c.contype = 'f' and t.relnamespace = 'public'::regnamespace`,
    );
    const { rows: indexed } = await testDb.client.query<{ key: string }>(
      `select t.relname || '.' || a.attname as key from pg_index i
       join pg_class t on t.oid = i.indrelid
       join pg_attribute a on a.attrelid = t.oid and a.attnum = i.indkey[0]
       where t.relnamespace = 'public'::regnamespace`,
    );
    const leading = new Set(indexed.map((row) => row.key));

    // Act
    const unindexed = foreignKeys.map((row) => row.key).filter((key) => !leading.has(key));

    // Assert
    expect(foreignKeys.length).toBeGreaterThanOrEqual(50);
    expect(unindexed.toSorted()).toEqual(UNINDEXED_FOREIGN_KEYS);
  });

  it("guards every cost column with a check constraint", async () => {
    const { rows } = await testDb.client.query<{ name: string }>(
      "select conname as name from pg_constraint where contype = 'c' and conname like '%cost_ck'",
    );

    expect(rows.map((row) => row.name).toSorted()).toEqual(
      COST_TABLES.map((table) => `${table}_cost_ck`),
    );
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
