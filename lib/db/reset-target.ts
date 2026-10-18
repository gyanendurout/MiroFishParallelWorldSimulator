import path from "node:path";

import type { Env } from "@/lib/config/env";

export type ResetTarget =
  | { readonly kind: "remove"; readonly dir: string }
  | { readonly kind: "skip"; readonly reason: string }
  | { readonly kind: "refuse"; readonly reason: string };

/** Local databases live under `<project>/.data` (gitignored); nothing outside it is ever deleted. */
const DATA_DIR = ".data";
/** PGlite treats `file://<path>` as the on-disk path after the prefix (no URL decoding). */
const FILE_SCHEME = "file://";
const LOCK_ERROR_CODES: ReadonlySet<string> = new Set(["EBUSY", "EPERM"]);

/** The filesystem path behind PGLITE_DIR, or null for in-memory and browser stores (memory://, idb://). */
function onDiskPath(pgliteDir: string): string | null {
  if (pgliteDir.startsWith(FILE_SCHEME)) return pgliteDir.slice(FILE_SCHEME.length);
  return pgliteDir.includes("://") ? null : pgliteDir;
}

function isStrictlyInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

/**
 * What `pnpm db:reset` may delete: a PGlite data directory strictly inside `<project>/.data`
 * (FOLDER_STRUCTURE.md section 8). Postgres is never touched, stores that are not on disk are
 * skipped, and anything else (the project root, `.data` itself, source folders, other projects) is
 * refused so a mistyped PGLITE_DIR can never delete unrelated files. Reasons never include URLs.
 */
export function resolveResetTarget(env: Env, projectRoot: string): ResetTarget {
  if (env.DATABASE_DRIVER === "postgres") {
    return {
      kind: "refuse",
      reason: "DATABASE_DRIVER=postgres: db:reset only deletes a local PGlite directory",
    };
  }
  const diskPath = onDiskPath(env.PGLITE_DIR);
  if (diskPath === null) {
    return { kind: "skip", reason: `PGLITE_DIR=${env.PGLITE_DIR} is not stored on disk` };
  }

  const dataRoot = path.join(path.resolve(projectRoot), DATA_DIR);
  const dir = path.resolve(projectRoot, diskPath);
  if (!isStrictlyInside(dataRoot, dir)) {
    return {
      kind: "refuse",
      reason: `PGLITE_DIR resolves to ${dir}, which is not inside ${dataRoot}; delete it by hand`,
    };
  }
  return { kind: "remove", dir };
}

/** The failure line of `pnpm db:reset`; the lock hint only when the OS reports a busy or locked file. */
export function describeResetFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  return typeof code === "string" && LOCK_ERROR_CODES.has(code)
    ? `${message} (is pnpm dev or another process using the directory?)`
    : message;
}
