import { vercelEnv, vercelProductionHost } from "@/lib/config/runtime";

/**
 * Serve options for /api/inngest. Unauthenticated sync is always off (Phase 5 L3): a PUT must carry a valid
 * signature in cloud mode. In production the serve origin is pinned to the project's production host
 * rather than derived from the (spoofable) request Host header.
 */
export function inngestServeOptions(): { enableUnauthedSync: false; serveOrigin?: string } {
  const host = vercelEnv() === "production" ? vercelProductionHost() : undefined;
  return { enableUnauthedSync: false, ...(host ? { serveOrigin: `https://${host}` } : {}) };
}
