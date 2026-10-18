import path from "node:path";

import { describe, expect, it } from "vitest";

import { parseEnv } from "@/lib/config/env";

import { describeResetFailure, resolveResetTarget } from "./reset-target";

const ROOT = path.resolve("/workspace/pws");
const DATABASE_URL = "postgresql://postgres:s3cr3t@db.example.com:5432/postgres";

const targetFor = (pgliteDir: string) =>
  resolveResetTarget(parseEnv({ PGLITE_DIR: pgliteDir }), ROOT);

describe("resolveResetTarget", () => {
  it("removes the default PGlite directory", () => {
    expect(resolveResetTarget(parseEnv({}), ROOT)).toEqual({
      kind: "remove",
      dir: path.join(ROOT, ".data", "pglite"),
    });
  });

  it.each([
    ["./.data/pglite", ".data/pglite"],
    [".data/pglite-e2e", ".data/pglite-e2e"],
    ["file://./.data/pglite", ".data/pglite"],
    ["file://.data/pglite-e2e", ".data/pglite-e2e"],
  ])("removes PGLITE_DIR=%s inside the project's .data directory", (pgliteDir, relative) => {
    expect(targetFor(pgliteDir)).toEqual({ kind: "remove", dir: path.join(ROOT, relative) });
  });

  it.each([
    ".data",
    "./.data/",
    ".",
    "./app",
    "./.git",
    "./package.json",
    "..",
    "../other-project/.data/pglite",
    path.resolve("/elsewhere/.data/pglite"),
    "file://./app",
    "file://",
  ])("refuses PGLITE_DIR=%s, which is not inside the project's .data directory", (pgliteDir) => {
    expect(targetFor(pgliteDir)).toMatchObject({ kind: "refuse" });
  });

  it("explains that PGLITE_DIR must be a subdirectory of .data when it is .data itself", () => {
    expect(targetFor(".data")).toEqual({
      kind: "refuse",
      reason: expect.stringContaining(`must be a subdirectory of ${path.join(ROOT, ".data")}`),
    });
  });

  it("refuses when the app runs on Postgres, without echoing the URL", () => {
    const target = resolveResetTarget(parseEnv({ DATABASE_URL }), ROOT);

    expect(target).toMatchObject({ kind: "refuse", reason: expect.stringContaining("postgres") });
    expect(JSON.stringify(target)).not.toContain("s3cr3t");
  });

  it.each(["memory://", "idb://pws"])("has nothing on disk to remove for %s", (pgliteDir) => {
    expect(targetFor(pgliteDir)).toMatchObject({ kind: "skip" });
  });
});

describe("describeResetFailure", () => {
  it.each(["EBUSY", "EPERM"])("adds the lock hint for %s", (code) => {
    const error = Object.assign(new Error(`${code}: resource busy or locked`), { code });

    expect(describeResetFailure(error)).toBe(
      `${code}: resource busy or locked (is pnpm dev or another process using the directory?)`,
    );
  });

  it("reports other failures as they are", () => {
    const error = Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" });

    expect(describeResetFailure(error)).toBe("ENOSPC: no space left on device");
    expect(describeResetFailure("plain failure")).toBe("plain failure");
  });
});
