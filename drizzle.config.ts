import { config as loadEnvFiles } from "dotenv";
import { defineConfig } from "drizzle-kit";

import { DEFAULT_PGLITE_DIR } from "./lib/config/limits";

loadEnvFiles({ path: [".env.local", ".env"], quiet: true });

const value = (key: string) => process.env[key]?.trim() || undefined;

// Same driver rule as lib/config/env.ts: explicit DATABASE_DRIVER, else postgres when DATABASE_URL is set.
const databaseUrl = value("DATABASE_URL");
const driver = value("DATABASE_DRIVER") ?? (databaseUrl ? "postgres" : "pglite");
// Migrations and Studio need a direct (non-transaction-pooler) connection: DIRECT_URL first.
const postgresUrl = value("DIRECT_URL") ?? databaseUrl;

const shared = {
  schema: "./lib/db/schema/index.ts",
  out: "./lib/db/migrations",
  dialect: "postgresql",
  casing: "snake_case",
  strict: true,
  verbose: true,
} as const;

function drizzleKitConfig() {
  // `generate` never connects. `studio` (and `push`, if used) target the same database as the app;
  // for PGlite stop `pnpm dev` first, because PGlite allows one process per data directory.
  if (driver !== "postgres") {
    return defineConfig({
      ...shared,
      driver: "pglite",
      dbCredentials: { url: value("PGLITE_DIR") ?? DEFAULT_PGLITE_DIR },
    });
  }
  if (!postgresUrl) {
    throw new Error(
      "DATABASE_DRIVER=postgres needs DIRECT_URL or DATABASE_URL (see .env.example).",
    );
  }
  return defineConfig({ ...shared, dbCredentials: { url: postgresUrl } });
}

export default drizzleKitConfig();
