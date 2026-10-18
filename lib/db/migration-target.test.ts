import { describe, expect, it } from "vitest";

import { parseEnv } from "@/lib/config/env";

import { resolveMigrationTarget } from "./migration-target";

const POOLER = "postgresql://postgres.ref:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres";
const DIRECT = "postgresql://postgres:pw@db.ref.supabase.co:5432/postgres";

describe("resolveMigrationTarget", () => {
  describe("on Vercel builds", () => {
    const vercel = { onVercel: true };

    it("fails instead of skipping when PGlite is selected (read-only filesystem)", () => {
      expect(() => resolveMigrationTarget(parseEnv({}), vercel)).toThrow(/Vercel/);
    });

    it("requires DIRECT_URL even when DATABASE_URL is a direct connection", () => {
      expect(() => resolveMigrationTarget(parseEnv({ DATABASE_URL: DIRECT }), vercel)).toThrow(
        /DIRECT_URL is required/,
      );
    });

    it("migrates over DIRECT_URL", () => {
      const target = resolveMigrationTarget(
        parseEnv({ DATABASE_URL: POOLER, DIRECT_URL: DIRECT }),
        vercel,
      );

      expect(target).toEqual({ kind: "postgres", url: DIRECT, source: "DIRECT_URL" });
    });
  });

  it("skips when the pglite driver is selected", () => {
    const target = resolveMigrationTarget(parseEnv({}));

    expect(target.kind).toBe("skip");
  });

  it("prefers DIRECT_URL over the pooled DATABASE_URL", () => {
    const target = resolveMigrationTarget(parseEnv({ DATABASE_URL: POOLER, DIRECT_URL: DIRECT }));

    expect(target).toEqual({ kind: "postgres", url: DIRECT, source: "DIRECT_URL" });
  });

  it("falls back to DATABASE_URL when it is a direct connection", () => {
    const target = resolveMigrationTarget(parseEnv({ DATABASE_URL: DIRECT }));

    expect(target).toEqual({ kind: "postgres", url: DIRECT, source: "DATABASE_URL" });
  });

  it("refuses to migrate through the transaction pooler (port 6543)", () => {
    expect(() => resolveMigrationTarget(parseEnv({ DATABASE_URL: POOLER }))).toThrow(/DIRECT_URL/);
    expect(() =>
      resolveMigrationTarget(parseEnv({ DATABASE_URL: DIRECT, DIRECT_URL: POOLER })),
    ).toThrow(/6543/);
  });

  it("accepts a URL whose port cannot be parsed (the driver reports connection errors)", () => {
    const odd = "postgresql://user:pw@db.example.com:99999/postgres";

    expect(resolveMigrationTarget(parseEnv({ DATABASE_URL: odd }))).toMatchObject({
      kind: "postgres",
    });
  });

  it("never echoes the connection string in the error", () => {
    expect(() => resolveMigrationTarget(parseEnv({ DATABASE_URL: POOLER }))).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining("pw@") }),
    );
  });
});
