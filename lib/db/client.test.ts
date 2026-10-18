import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { clearEnvCache, parseEnv } from "@/lib/config/env";

import { closeDatabase, createDatabase, databaseConfigFromEnv, getDatabase, getDb } from "./client";
import { appMeta } from "./schema";

describe("databaseConfigFromEnv", () => {
  it("maps the pglite driver to its data directory", () => {
    const config = databaseConfigFromEnv(parseEnv({ PGLITE_DIR: "./.data/custom" }));

    expect(config).toEqual({ driver: "pglite", dataDir: "./.data/custom" });
  });

  it("maps the postgres driver to the pooled DATABASE_URL", () => {
    const url = "postgres://user:pass@pooler.example.com:6543/postgres";

    const config = databaseConfigFromEnv(
      parseEnv({ DATABASE_URL: url, DIRECT_URL: "postgres://direct" }),
    );

    expect(config).toEqual({ driver: "postgres", url });
  });
});

describe("createDatabase", () => {
  it("creates a file-backed PGlite database, migrates it on first use and persists data", async () => {
    // Arrange
    const root = await mkdtemp(path.join(os.tmpdir(), "pws-pglite-"));
    const dataDir = path.join(root, "nested", "db");

    try {
      // Act
      const first = await createDatabase({ driver: "pglite", dataDir });
      await first.db.insert(appMeta).values({ key: "persisted", value: { ok: true } });
      await first.close();

      const reopened = await createDatabase({ driver: "pglite", dataDir });
      const rows = await reopened.db.select().from(appMeta);
      await reopened.close();

      // Assert
      expect(first.driver).toBe("pglite");
      expect(rows.map((row) => row.key)).toEqual(["persisted"]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("creates the missing parents of a fresh file:// data directory, like a plain path", async () => {
    // Arrange
    const root = await mkdtemp(path.join(os.tmpdir(), "pws-pglite-"));
    const dataDir = `file://${path.join(root, "missing-parent", "db")}`;

    try {
      // Act
      const handle = await createDatabase({ driver: "pglite", dataDir });
      const rows = await handle.db.select().from(appMeta);
      await handle.close();

      // Assert
      expect(rows).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("creates a postgres client lazily, without connecting until the first query", async () => {
    const handle = await createDatabase({
      driver: "postgres",
      url: "postgres://u:p@127.0.0.1:9/none",
    });

    expect(handle.driver).toBe("postgres");
    await expect(handle.close()).resolves.toBeUndefined();
  });
});

describe("getDatabase", () => {
  afterEach(async () => {
    await closeDatabase();
    vi.unstubAllEnvs();
    clearEnvCache();
  });

  it("returns one shared, migrated instance per process", async () => {
    vi.stubEnv("PGLITE_DIR", "memory://");
    clearEnvCache();

    const [first, second] = await Promise.all([getDatabase(), getDatabase()]);
    const db = await getDb();

    expect(first).toBe(second);
    expect(db).toBe(first.db);
    await expect(db.select().from(appMeta)).resolves.toEqual([]);
  });

  it("reports invalid configuration as a rejected promise, never a synchronous throw", async () => {
    vi.stubEnv("DATABASE_DRIVER", "mysql");
    clearEnvCache();

    let pending: Promise<unknown> | undefined;
    expect(() => {
      pending = getDatabase();
    }).not.toThrow();
    await expect(pending).rejects.toThrow(/DATABASE_DRIVER/);
  });

  it("starts fresh after closeDatabase()", async () => {
    vi.stubEnv("PGLITE_DIR", "memory://");
    clearEnvCache();

    const first = await getDatabase();
    await closeDatabase();
    const second = await getDatabase();

    expect(second).not.toBe(first);
  });
});
