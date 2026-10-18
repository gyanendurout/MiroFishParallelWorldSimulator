import type { LlmPurpose, LlmRole } from "@/lib/engine/schemas/enums";

import type { Env } from "./env";

/**
 * Role, temperature, output limit and effort per purpose (ENGINE.md section 0.4). `maxOutputTokens`
 * is mandatory on every call: without it the AI SDK asks Anthropic for 128,000 (FR-COST-08).
 */
export type Effort = "low" | "medium";
export interface PurposeSettings {
  readonly role: LlmRole;
  readonly temperature: number;
  readonly maxOutputTokens: number;
  readonly effort: Effort;
}

export const PURPOSE_SETTINGS = {
  kg_extract: { role: "analyst", temperature: 0, maxOutputTokens: 4_000, effort: "medium" },
  kg_merge: { role: "analyst", temperature: 0, maxOutputTokens: 1_500, effort: "medium" },
  population_spec: { role: "analyst", temperature: 0.4, maxOutputTokens: 6_000, effort: "medium" },
  persona_batch: { role: "agent", temperature: 0.9, maxOutputTokens: 5_000, effort: "low" },
  seed_posts: { role: "agent", temperature: 0.9, maxOutputTokens: 3_000, effort: "low" },
  agent_turn: { role: "agent", temperature: 0.9, maxOutputTokens: 700, effort: "low" },
  memory_summary: { role: "agent", temperature: 0.3, maxOutputTokens: 300, effort: "low" },
  narratives: { role: "analyst", temperature: 0.4, maxOutputTokens: 2_500, effort: "medium" },
  report_section: { role: "writer", temperature: 0.4, maxOutputTokens: 3_500, effort: "medium" },
  report_summary: { role: "writer", temperature: 0.4, maxOutputTokens: 4_000, effort: "medium" },
  interview_chat: { role: "agent", temperature: 0.8, maxOutputTokens: 800, effort: "low" },
  panel_answer: { role: "agent", temperature: 0.9, maxOutputTokens: 1_500, effort: "low" },
  panel_map: { role: "analyst", temperature: 0, maxOutputTokens: 4_000, effort: "medium" },
} as const satisfies Record<LlmPurpose, PurposeSettings>;

/** The role defaults that AGENT_TEMPERATURE / ANALYST_TEMPERATURE / WRITER_TEMPERATURE replace. */
export const ROLE_DEFAULT_TEMPERATURE: Readonly<Record<LlmRole, number>> = {
  agent: 0.9,
  analyst: 0.4,
  writer: 0.4,
};

export function modelForRole(env: Env, role: LlmRole): string {
  return { agent: env.AI_MODEL_AGENT, analyst: env.AI_MODEL_ANALYST, writer: env.AI_MODEL_WRITER }[
    role
  ];
}

/**
 * Plan decision: a role temperature from the env applies to the purposes that use the role's
 * default (agent 0.9, analyst/writer 0.4); purposes with their own value (extraction and mapping
 * at 0, memory summaries at 0.3, chat at 0.8) keep it.
 */
export function temperatureFor(env: Env, purpose: LlmPurpose): number {
  const settings = PURPOSE_SETTINGS[purpose];
  if (settings.temperature !== ROLE_DEFAULT_TEMPERATURE[settings.role]) return settings.temperature;
  return {
    agent: env.AGENT_TEMPERATURE,
    analyst: env.ANALYST_TEMPERATURE,
    writer: env.WRITER_TEMPERATURE,
  }[settings.role];
}

/**
 * Model families whose API rejects sampling parameters (temperature, top_p, top_k): structuredCall
 * omits them (ENGINE.md section 0.4). They match as substrings, like the AI SDK's Anthropic
 * capability table, so dated ids (`claude-sonnet-5-5-20261001`) and gateway ids
 * (`anthropic/claude-opus-5`) match too. Agent diversity comes from attributes-first sampling,
 * persona specificity and stubbornness, not temperature; `temperatureFor` applies to other models.
 */
export const MODEL_FAMILIES_WITHOUT_SAMPLING: readonly string[] = [
  "claude-haiku-5",
  "claude-sonnet-5",
  "claude-opus-5",
  "claude-fable-5",
  "claude-opus-4-7",
  "claude-opus-4-8",
];

export function acceptsSampling(modelId: string): boolean {
  return !MODEL_FAMILIES_WITHOUT_SAMPLING.some((family) => modelId.includes(family));
}

/** Direct-provider model ids accepted as run overrides (API.md section 1.6). */
export const ALLOWED_MODELS: readonly string[] = [
  "claude-haiku-5-5",
  "claude-sonnet-5-5",
  "claude-opus-5-5",
];

/** ALLOWED_MODELS plus the models configured in the environment (which may name other providers'). */
export function allowedModels(env: Env): readonly string[] {
  return [
    ...new Set([...ALLOWED_MODELS, env.AI_MODEL_AGENT, env.AI_MODEL_ANALYST, env.AI_MODEL_WRITER]),
  ];
}

/**
 * `providerOptions.anthropic.structuredOutputMode` per model (plan decision): native output_format
 * for the 5.5 family; the live smoke test (TESTING.md section 14) is the check, and switching one
 * entry to "jsonTool" is the fallback if a model rejects native structured output.
 */
export const ANTHROPIC_STRUCTURED_OUTPUT_MODE: Readonly<
  Record<string, "outputFormat" | "jsonTool" | "auto">
> = {
  "claude-haiku-5-5": "outputFormat",
  "claude-sonnet-5-5": "outputFormat",
  "claude-opus-5-5": "outputFormat",
};
