/**
 * `pnpm db:reset`: deletes the local PGlite data directory (PGLITE_DIR, default ./.data/pglite) so the
 * next start migrates a fresh database. Stop `pnpm dev` first: PGlite allows one process per directory.
 * Refuses when the app runs on Postgres and for directories outside the project (lib/db/reset-target.ts).
 */
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";

import { config } from "dotenv";

import { parseEnv } from "../lib/config/env";
import { resolveResetTarget } from "../lib/db/reset-target";

const TAG = "[db:reset]";

async function main(): Promise<void> {
  config({ path: [".env.local", ".env"], quiet: true });
  const target = resolveResetTarget(parseEnv(process.env), process.cwd());

  if (target.kind === "refuse") {
    console.error(`${TAG} refused: ${target.reason}.`);
    process.exitCode = 1;
    return;
  }
  if (target.kind === "skip") {
    console.info(`${TAG} ${target.reason}; nothing to remove.`);
    return;
  }
  if (!existsSync(target.dir)) {
    console.info(`${TAG} ${target.dir} does not exist; nothing to remove.`);
    return;
  }

  await rm(target.dir, { recursive: true, force: true });
  console.info(`${TAG} removed ${target.dir}`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`${TAG} failed: ${message} (is pnpm dev or another process using the directory?)`);
  process.exitCode = 1;
});
