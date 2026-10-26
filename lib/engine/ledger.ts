// lib/engine/ledger.ts — the per-step warning handler (G1 ruling, T2.11c): unrecorded paid calls still count
import { z } from "zod";

import type { AiWarningSink } from "@/lib/ai/structured";
import { LEDGER_RETRY_DELAY_MS } from "@/lib/config/limits";
import type { Repositories } from "@/lib/db/repositories";
import { JOB_REF_TYPES } from "@/lib/engine/schemas";
import type { Json } from "@/lib/utils/json";
import type { Logger } from "@/lib/utils/logger";

import { chargeCall } from "./context";

/** `llm.ledger_write_failed` as lib/ai warns it after the ledger sink's retry also failed. */
const LedgerFailureSchema = z.object({
  costUsd: z.number().finite().min(0),
  model: z.string(),
  attempt: z.int().min(1),
  errorMessage: z.string(),
  ref: z.object({
    scenarioId: z.string(),
    refType: z.enum(JOB_REF_TYPES),
    refId: z.string(),
    worldId: z.string().nullish(),
    runId: z.string().nullish(),
  }),
});

/** One warn job event for the step (API §5.2): the call's refs stay out of the payload. */
export type WarningReport = { readonly code: string; readonly message: string; readonly data: { readonly [key: string]: Json } };

const LEDGER_FAILURE_MESSAGE = "A model call's cost could not be written to the ledger; it was added to the totals.";

/**
 * The AI client's `onWarning` for one job step. Every warning goes to the engine log; `llm.ledger_write_failed` also
 * returns the promise of a `warn` job event and of the charge to the call's run and group (or world), so cost caps
 * never undercount (DATA_MODEL §4.21: cost_usd >= Σ llm_calls). The AI layer awaits it before the call returns.
 */
export function stepWarningSink(input: {
  readonly repos: Repositories;
  readonly log: Logger;
  readonly report: (event: WarningReport) => Promise<void>;
}): AiWarningSink {
  return (code, data) => {
    input.log.warn(code, data);
    if (code !== "llm.ledger_write_failed") return;
    const parsed = LedgerFailureSchema.safeParse(data);
    if (!parsed.success) return;
    const { ref, ...payload } = parsed.data;
    const write = (): Promise<void> =>
      input.repos.transaction((tx) => chargeCall(tx, { runId: ref.runId ?? null, refType: ref.refType, worldId: ref.worldId ?? null, costUsd: payload.costUsd }));
    // The database just failed the ledger twice: the charge gets its own retry before the loss is only logged (review I3).
    const charge = write().catch(async () => {
      await new Promise((resolve) => setTimeout(resolve, LEDGER_RETRY_DELAY_MS));
      await write();
    });
    return Promise.all([input.report({ code, message: LEDGER_FAILURE_MESSAGE, data: payload }), charge]).then(() => undefined);
  };
}
