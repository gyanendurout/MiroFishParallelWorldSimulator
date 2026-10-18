import { Inngest } from "inngest";

import { CHECKPOINT_MAX_RUNTIME_S } from "@/lib/config/limits";
import { vercelEnv } from "@/lib/config/runtime";

export const INNGEST_APP_ID = "parallel-world-simulator";

/**
 * Deployed Vercel environments always run in Inngest Cloud mode: dev mode (INNGEST_DEV) skips request
 * signature verification, so a stray INNGEST_DEV there would let anyone invoke functions.
 */
const deployment = vercelEnv();
const isDeployed = deployment === "production" || deployment === "preview";

/** Checkpointing settings for every request served by /api/inngest (see lib/config/limits.ts). */
export const CHECKPOINTING = { maxRuntime: `${CHECKPOINT_MAX_RUNTIME_S}s` } as const;

/**
 * Inngest client (SDK v4), DESIGN.md section 3. Inngest invokes /api/inngest once per step (or per
 * checkpointed batch of steps); see lib/config/limits.ts for how maxRuntime fits the route's cap
 * (the SDK default for serve() is only 10 s). The SDK reads INNGEST_EVENT_KEY and INNGEST_SIGNING_KEY
 * itself; local development against `pnpm inngest:dev` needs INNGEST_DEV=1. With JOB_DRIVER=inline
 * this client is never called.
 */
export const inngest = new Inngest({
  id: INNGEST_APP_ID,
  checkpointing: CHECKPOINTING,
  ...(isDeployed ? { isDev: false } : {}),
});
