import { afterEach, describe, expect, it, vi } from "vitest";

import { clearEnvCache } from "@/lib/config/env";

import { closeDatabase, createDatabase, getDatabase } from "./client";

// Top-level mock (Vitest 5 rejects vi.mock inside describe/it): every PGlite migration fails in this file.
vi.mock("drizzle-orm/pglite/migrator", () => ({
  migrate: vi.fn(async () => {
    throw new Error("broken migration");
  }),
}));

describe("PGlite migration failures", () => {
  afterEach(async () => {
    await closeDatabase();
    vi.unstubAllEnvs();
    clearEnvCache();
  });

  it("wraps the error with the data directory and keeps the cause", async () => {
    const result = createDatabase({ driver: "pglite", dataDir: "memory://" });

    await expect(result).rejects.toThrow('PGlite migration failed for "memory://"');
    await expect(result).rejects.toHaveProperty("cause.message", "broken migration");
  });

  it("does not cache a failed process-wide handle, so the next call retries", async () => {
    vi.stubEnv("PGLITE_DIR", "memory://");
    clearEnvCache();

    const first = getDatabase();
    await expect(first).rejects.toThrow(/PGlite migration failed/);
    const second = getDatabase();

    expect(second).not.toBe(first);
    await expect(second).rejects.toThrow(/PGlite migration failed/);
  });
});
