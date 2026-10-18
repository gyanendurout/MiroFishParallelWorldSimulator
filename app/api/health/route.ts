import { connection } from "next/server";

import { getEnv, type AiProvider, type DatabaseDriver, type JobDriver } from "@/lib/config/env";
import { APP_VERSION } from "@/lib/config/version";
import { InternalError } from "@/lib/utils/errors";
import { createLogger } from "@/lib/utils/logger";

export interface HealthData {
  readonly db: DatabaseDriver;
  readonly jobs: JobDriver;
  readonly provider: AiProvider;
  readonly version: string;
}

const NO_STORE = { "Cache-Control": "no-store" } as const;
const CONFIG_INVALID = "Server configuration is invalid; see the server log.";
const log = createLogger("api/health");

/**
 * GET /api/health: which drivers this process runs with, in the API.md section 1.1 envelope:
 * `{ ok: true, data }`, or 503 `{ ok: false, error: { code: "INTERNAL", message } }` when the
 * configuration is invalid. The full report of API.md R30 replaces this in T3.1.
 */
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
    return Response.json({ ok: true, data }, { headers: NO_STORE });
  } catch (error) {
    // Variable names and expected shapes go to the server log only; the response stays generic.
    log.error("health.config_invalid", { err: error });
    const failure = new InternalError(CONFIG_INVALID, { cause: error }, 503);
    return Response.json(failure.toEnvelope(), { status: failure.status, headers: NO_STORE });
  }
}
