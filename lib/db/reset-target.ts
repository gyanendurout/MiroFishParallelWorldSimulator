import path from "node:path";

import type { Env } from "@/lib/config/env";

export type ResetTarget =
  | { readonly kind: "remove"; readonly dir: string }
  | { readonly kind: "skip"; readonly reason: string }
  | { readonly kind: "refuse"; readonly reason: string };

/**
 * What `pnpm db:reset` may delete: the local PGlite data directory and nothing else
 * (FOLDER_STRUCTURE.md section 8). Postgres is never touched, scheme directories such as memory://
 * have nothing on disk, and a PGLITE_DIR outside the project is refused so a mistyped value can never
 * delete unrelated files. Reasons never include connection strings.
 */
export function resolveResetTarget(env: Env, projectRoot: string): ResetTarget {
  if (env.DATABASE_DRIVER === "postgres") {
    return {
      kind: "refuse",
      reason: "DATABASE_DRIVER=postgres: db:reset only deletes a local PGlite directory",
    };
  }
  if (env.PGLITE_DIR.includes("://")) {
    return { kind: "skip", reason: `PGLITE_DIR=${env.PGLITE_DIR} is not stored on disk` };
  }

  const root = path.resolve(projectRoot);
  const dir = path.resolve(root, env.PGLITE_DIR);
  const relative = path.relative(root, dir);
  const isInsideRoot =
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative);
  if (!isInsideRoot) {
    return {
      kind: "refuse",
      reason: `PGLITE_DIR resolves to ${dir}, which is not inside the project; delete it by hand`,
    };
  }
  return { kind: "remove", dir };
}
