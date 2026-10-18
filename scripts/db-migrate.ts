/**
 * `pnpm db:migrate`: applies lib/db/migrations to Postgres over a direct connection (DIRECT_URL, or a
 * direct DATABASE_URL locally; the transaction pooler is refused). Runs in the Vercel build command
 * before `next build` (vercel.json), where DIRECT_URL is required so nothing ships unmigrated.
 * Locally, with DATABASE_DRIVER=pglite, it is a no-op: PGlite migrates on first use.
 */
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

import { parseEnv } from "../lib/config/env";
import { resolveMigrationTarget } from "../lib/db/migration-target";
import { MIGRATIONS_FOLDER } from "../lib/db/paths";

const TAG = "[db:migrate]";

async function main(): Promise<void> {
  config({ path: [".env.local", ".env"], quiet: true });
  const target = resolveMigrationTarget(parseEnv(process.env), {
    onVercel: Boolean(process.env.VERCEL),
  });

  if (target.kind === "skip") {
    console.info(`${TAG} ${target.reason}; nothing to do.`);
    return;
  }

  const client = postgres(target.url, { max: 1, onnotice: () => undefined });
  try {
    console.info(`${TAG} applying migrations from lib/db/migrations via ${target.source} ...`);
    await migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS_FOLDER });
    console.info(`${TAG} done.`);
  } finally {
    await client.end();
  }
}

/** Message plus the root cause (Drizzle wraps driver errors); never prints the connection string. */
function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause instanceof Error ? ` (cause: ${error.cause.message})` : "";
  return `${error.message}${cause}`;
}

main().catch((error: unknown) => {
  console.error(`${TAG} failed: ${describe(error)}`);
  process.exitCode = 1;
});
