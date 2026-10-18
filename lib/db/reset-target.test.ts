import path from "node:path";

import { describe, expect, it } from "vitest";

import { parseEnv } from "@/lib/config/env";

import { resolveResetTarget } from "./reset-target";

const ROOT = path.resolve("/workspace/pws");
const DATABASE_URL = "postgresql://postgres:s3cr3t@db.example.com:5432/postgres";

describe("resolveResetTarget", () => {
  it("removes the default PGlite directory inside the project", () => {
    expect(resolveResetTarget(parseEnv({}), ROOT)).toEqual({
      kind: "remove",
      dir: path.join(ROOT, ".data", "pglite"),
    });
  });

  it("removes a custom PGlite directory inside the project", () => {
    expect(resolveResetTarget(parseEnv({ PGLITE_DIR: "./.data/pglite-e2e" }), ROOT)).toEqual({
      kind: "remove",
      dir: path.join(ROOT, ".data", "pglite-e2e"),
    });
  });

  it("refuses when the app runs on Postgres, without echoing the URL", () => {
    const target = resolveResetTarget(parseEnv({ DATABASE_URL }), ROOT);

    expect(target).toMatchObject({ kind: "refuse", reason: expect.stringContaining("postgres") });
    expect(JSON.stringify(target)).not.toContain("s3cr3t");
  });

  it("has nothing to remove for an in-memory database", () => {
    expect(resolveResetTarget(parseEnv({ PGLITE_DIR: "memory://" }), ROOT)).toMatchObject({
      kind: "skip",
    });
  });

  it.each([".", "..", "../other-project/.data", path.resolve("/elsewhere/pglite")])(
    "refuses PGLITE_DIR=%s, which is not inside the project",
    (dir) => {
      expect(resolveResetTarget(parseEnv({ PGLITE_DIR: dir }), ROOT)).toMatchObject({
        kind: "refuse",
      });
    },
  );
});
