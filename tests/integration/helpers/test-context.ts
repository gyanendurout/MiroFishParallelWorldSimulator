// tests/integration/helpers/test-context.ts
import { createLlmCallRecorder } from "@/lib/ai/calls";
import { createAiClient } from "@/lib/ai/structured";
import type { AiClient } from "@/lib/ai/types";
import { getEnv } from "@/lib/config/env";
import type { Database } from "@/lib/db/client";
import { createRepositories } from "@/lib/db/repositories";
import { createTestDb } from "@/lib/db/test-db";
import { buildEngineContext, ledgerSink, type EngineContext } from "@/lib/engine/context";
import { fixedClock } from "@/lib/utils/clock";

export const TEST_CLOCK_ISO = "2026-10-18T12:00:00.000Z";
export type TestEngine = {
  readonly ctx: EngineContext;
  readonly db: Database;
  reset(): Promise<void>;
  close(): Promise<void>;
};

/** Mock client whose every attempt costs `usd` in the ledger, charged through the engine's sink (mock calls are free otherwise). */
function pricedMockAi(db: Database, usd: number): AiClient {
  const record = createLlmCallRecorder(ledgerSink(createRepositories(db)), { logPrompts: false });
  return createAiClient({ env: getEnv(), onCall: (r) => record({ ...r, costUsd: usd }) });
}

/** Fresh in-memory PGlite (Phase 1 createTestDb) + the mock AI (tests pin AI_PROVIDER=mock) + a fixed clock. */
export async function createTestEngine(
  options: { readonly usdPerCall?: number } = {},
): Promise<TestEngine> {
  const t = await createTestDb();
  const ai = options.usdPerCall === undefined ? undefined : pricedMockAi(t.db, options.usdPerCall);
  const ctx = buildEngineContext({
    db: t.db,
    clock: fixedClock(TEST_CLOCK_ISO),
    ...(ai ? { ai } : {}),
  });
  return { ctx, db: t.db, reset: t.reset, close: t.close };
}
