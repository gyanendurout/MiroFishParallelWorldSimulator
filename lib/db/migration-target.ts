import type { Env } from "@/lib/config/env";

/** Supabase transaction pooler: no prepared statements or session state, so never migrate through it. */
export const TRANSACTION_POOLER_PORT = "6543";

export type MigrationTarget =
  | { readonly kind: "skip"; readonly reason: string }
  | {
      readonly kind: "postgres";
      readonly url: string;
      readonly source: "DIRECT_URL" | "DATABASE_URL";
    };

export interface MigrationContext {
  /** True during Vercel builds (`VERCEL` is set): a deployment must never go live unmigrated. */
  readonly onVercel: boolean;
}

function portOf(url: string): string | undefined {
  try {
    return new URL(url).port || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Where `pnpm db:migrate` applies migrations. Locally: DIRECT_URL, else DATABASE_URL when that is itself
 * a direct connection; PGlite needs no step because it migrates on first use. On Vercel builds
 * (docs/DEPLOYMENT.md section 4): DIRECT_URL is required and PGlite is refused (read-only filesystem).
 * The transaction pooler (port 6543) is always refused. Errors never include the connection string.
 */
export function resolveMigrationTarget(
  env: Env,
  context: MigrationContext = { onVercel: false },
): MigrationTarget {
  if (env.DATABASE_DRIVER === "pglite") {
    if (context.onVercel) {
      throw new Error(
        "DATABASE_DRIVER=pglite cannot run on Vercel (read-only filesystem). Set DATABASE_URL " +
          "(transaction pooler, port 6543) and DIRECT_URL (session pooler, port 5432).",
      );
    }
    return { kind: "skip", reason: "DATABASE_DRIVER=pglite: PGlite migrates on first use" };
  }

  if (context.onVercel && !env.DIRECT_URL) {
    throw new Error(
      "DIRECT_URL is required on Vercel builds: use the Supabase session pooler (port 5432).",
    );
  }

  const source = env.DIRECT_URL ? "DIRECT_URL" : "DATABASE_URL";
  const url = env.DIRECT_URL ?? env.DATABASE_URL;
  if (portOf(url) === TRANSACTION_POOLER_PORT) {
    throw new Error(
      `${source} points at the transaction pooler (port ${TRANSACTION_POOLER_PORT}). ` +
        "Set DIRECT_URL to the session pooler or a direct connection (port 5432) to run migrations.",
    );
  }
  return { kind: "postgres", url, source };
}
