import { connection } from "next/server";

import { getEnv, type AiProvider, type DatabaseDriver, type JobDriver } from "@/lib/config/env";
import { APP_VERSION } from "@/lib/config/version";

export interface HealthData {
  readonly db: DatabaseDriver;
  readonly jobs: JobDriver;
  readonly provider: AiProvider;
  readonly version: string;
}

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** GET /api/health: which drivers this process runs with (envelope `{ ok, data, error }`, DESIGN.md section 7). */
export async function GET(): Promise<Response> {
  // Request-time only: report the running process's configuration, never values captured at build time.
  await connection();

  try {
    const env = getEnv();
    const data: HealthData = {
      db: env.DATABASE_DRIVER,
      jobs: env.JOB_DRIVER,
      provider: env.AI_PROVIDER,
      version: APP_VERSION,
    };
    return Response.json({ ok: true, data, error: null }, { headers: NO_STORE });
  } catch (error) {
    // Details (variable names, expected shapes) stay in the server log.
    console.error("[api/health] invalid server configuration", error);
    return Response.json(
      { ok: false, data: null, error: "Server configuration is invalid; see the server log." },
      { status: 500, headers: NO_STORE },
    );
  }
}
