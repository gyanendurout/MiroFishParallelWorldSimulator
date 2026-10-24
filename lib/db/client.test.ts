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

/**
 * A fresh file-backed PGlite boot (initdb and every migration written to disk) has taken 2-3 minutes
 * on a loaded Windows machine, beyond the 120 s default of vitest.config.mts.
 */
const FILE_BACKED_TIMEOUT_MS = 300_000;

describe("createDatabase", () => {
  it(
    "creates a file:// database and its missing parents, migrates it once and persists data",
    { timeout: FILE_BACKED_TIMEOUT_MS, retry: 2 },
    async () => {
      // Arrange
      const root = await mkdtemp(path.join(os.tmpdir(), "pws-pglite-"));
      const dataDir = path.join(root, "missing-parent", "db");

      try {
        // Act: the only fresh file-backed boot of this file, then a reopen through the plain path.
        const first = await createDatabase({ driver: "pglite", dataDir: `file://${dataDir}` });
        const empty = await first.db.select().from(appMeta);
        await first.db.insert(appMeta).values({ key: "persisted", value: { ok: true } });
        await first.close();

        const reopened = await createDatabase({ driver: "pglite", dataDir });
        const rows = await reopened.db.select().from(appMeta);
        await reopened.close();

        // Assert
        expect(first.driver).toBe("pglite");
        expect(empty).toEqual([]);
        expect(rows.map((row) => row.key)).toEqual(["persisted"]);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );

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
