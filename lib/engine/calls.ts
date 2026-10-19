// lib/engine/calls.ts
import { modelForRole, PURPOSE_SETTINGS, temperatureFor } from "@/lib/config/models";
import type { Env } from "@/lib/config/env";
import type { LlmPurpose, LlmRole } from "@/lib/engine/schemas";

import { isMockMode, type EngineContext } from "./context";

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** The step-id prefix of one round's steps (a round's ledger total, D49). */
export const roundStepPrefix = (r: number): string => `round-${pad2(r)}-`;

/** Step names (API §6.3, ARCHITECTURE §7.7): identical under both drivers and in llm_calls.step_id. */
export const stepNames = {
  chunk: "chunk",
  extractBatch: (b: number): string => `extract-batch-${pad2(b)}`,
  mergeEntities: "merge-entities",
  populationSpec: "population-spec",
  agentsBatch: (b: number): string => `agents-batch-${pad2(b)}`,
  socialGraph: "social-graph",
  seedPosts: "seed-posts",
  init: "init",
  roundEvents: (r: number): string => `round-${pad2(r)}-events`,
  roundBatch: (r: number, b: number): string => `round-${pad2(r)}-batch-${pad2(b)}`,
  roundSettle: (r: number): string => `round-${pad2(r)}-settle`,
  roundNarratives: (r: number): string => `round-${pad2(r)}-narratives`,
  finalize: "finalize",
  dispatch: "dispatch",
  evidencePack: "evidence-pack",
  section: (id: string): string => `section-${id}`,
  summary: "summary-and-predictions",
  assemble: "assemble",
  panelBatch: (b: number): string => `batch-${pad2(b)}`,
  aggregate: "aggregate",
} as const;

/** `maxOutputTokens` and `temperature` every structured call must pass (FR-COST-08), plus a run's model override. */
export function callSettings(
  env: Env,
  purpose: LlmPurpose,
  modelId?: string,
): { maxOutputTokens: number; temperature: number; modelId?: string } {
  return {
    maxOutputTokens: PURPOSE_SETTINGS[purpose].maxOutputTokens,
    temperature: temperatureFor(env, purpose),
    ...(modelId ? { modelId } : {}),
  };
}

/** Model id recorded on generated rows: "mock" in mock mode (DM agents.model, entities.model …). */
export function modelLabel(ctx: EngineContext, role: LlmRole): string {
  return isMockMode(ctx) ? "mock" : modelForRole(ctx.env, role);
}
