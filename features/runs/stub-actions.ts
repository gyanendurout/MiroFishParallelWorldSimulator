"use server";

/**
 * TEMPORARY stand-ins for `features/runs/actions.ts` (Lane B T3.3; API.md R14/R15, §7.2). They answer with the standard
 * error envelope so the UI shows its normal error toast; under USE_FIXTURES the estimate is a deterministic formula so
 * the sheet can be checked visually. Switching the imports to `./actions` is the whole removal (T4.7.5 at the latest).
 */
import { getEnv } from "@/lib/config/env";
import type { CostEstimate } from "@/lib/engine/schemas/cost";
import type { ApiResult } from "@/lib/utils/api";
import { InternalError, ValidationError } from "@/lib/utils/errors";

import type { CreateRunGroupBody } from "./run-setup-model";

export type EstimateResult = Readonly<{ estimate: CostEstimate; warnings: readonly string[] }>;
export type CreatedRunGroup = Readonly<{ runGroup: { id: string } }>;

const NOT_READY = "Starting runs isn’t available yet.";
const CALLS_PER_REPLICA_ROUND = 28;
const USD_PER_CALL = 0.0003;
const MINUTES_PER_ROUND = 0.5;
const SCHEDULE_ROUNDS = 16;

export async function estimateRunGroupAction(
  draft: Omit<CreateRunGroupBody, "requestId">,
): Promise<ApiResult<EstimateResult>> {
  if (!getEnv().USE_FIXTURES) return new InternalError(NOT_READY, undefined, 503).toEnvelope();
  const rounds =
    draft.config.schedule.kind === "custom" ? draft.config.schedule.hours.length : (draft.config.schedule.rounds ?? SCHEDULE_ROUNDS);
  const replicas = draft.config.replicas;
  const calls = CALLS_PER_REPLICA_ROUND * rounds;
  const perReplica = Math.round(calls * USD_PER_CALL * 100) / 100;
  const estimate: CostEstimate = {
    agentCalls: calls * replicas,
    analystCalls: 12,
    writerCalls: 14,
    inputTokens: calls * replicas * 900,
    cachedInputTokens: calls * replicas * 600,
    outputTokens: calls * replicas * 120,
    usd: { perReplica, group: Math.round(perReplica * replicas * 100) / 100, report: 0.45 },
    wallClockMinutes: Math.max(1, Math.round(rounds * MINUTES_PER_ROUND)),
    priceTableVersion: "fixture",
    computedAt: "2026-10-18T14:30:00.000Z",
  };
  const warnings = replicas < 3 ? ["replicas below 3 make bands unreliable"] : [];
  return { ok: true, data: { estimate, warnings } };
}

export async function createRunGroupAction(
  body: CreateRunGroupBody,
): Promise<ApiResult<CreatedRunGroup>> {
  if (body.worldId.startsWith("fx-")) {
    return new ValidationError("Fixture worlds can’t start runs.", { reason: "fixture_id" }).toEnvelope();
  }
  return new InternalError(NOT_READY, undefined, 503).toEnvelope();
}

export async function draftVariantAction(groupId: string): Promise<ApiResult<{ draft: CreateRunGroupBody }>> {
  void groupId;
  return new InternalError(NOT_READY, undefined, 503).toEnvelope();
}

const NOT_AVAILABLE = "Run controls aren’t available yet.";

/** Contract stub for R17 (`cancelRunGroupAction`, Lane B T3.3). */
export async function cancelRunGroupAction(groupId: string): Promise<ApiResult<{ cancelled: number }>> {
  void groupId;
  return new InternalError(NOT_AVAILABLE, undefined, 503).toEnvelope();
}

/** Contract stub for R18 (`resumeRunGroupAction`, Lane B T3.3). */
export async function resumeRunGroupAction(groupId: string): Promise<ApiResult<{ resumed: readonly string[] }>> {
  void groupId;
  return new InternalError(NOT_AVAILABLE, undefined, 503).toEnvelope();
}
