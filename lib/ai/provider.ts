import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import {
  createProviderRegistry,
  type LanguageModel,
  type LogWarningsFunction,
  type SystemModelMessage,
} from "ai";

import type { AiProvider, Env } from "@/lib/config/env";
import {
  ANTHROPIC_STRUCTURED_OUTPUT_MODE,
  PURPOSE_SETTINGS,
  modelForRole,
} from "@/lib/config/models";
import type { LlmPurpose, LlmRole } from "@/lib/engine/schemas/enums";
import { InternalError } from "@/lib/utils/errors";
import { createLogger, type Logger } from "@/lib/utils/logger";

import type { SystemBlock } from "./types";

type RealProvider = Exclude<AiProvider, "mock">;
type ProviderOptions = NonNullable<SystemModelMessage["providerOptions"]>;

/**
 * AI SDK warnings (for example a setting the model does not support) go to the logger instead of
 * the console, each distinct warning once per process (ENGINE.md section 0.4).
 */
export function createSdkWarningLogger(log: Logger): LogWarningsFunction {
  const seen = new Set<string>();
  return ({ warnings, provider, model }) => {
    for (const warning of warnings) {
      const key = JSON.stringify([provider ?? null, model ?? null, warning]);
      if (seen.has(key)) continue;
      seen.add(key);
      log.warn("ai_sdk.warning", { provider, model, warning });
    }
  };
}

// Installed once, when this module is first evaluated; the AI SDK reads the hook on every call.
globalThis.AI_SDK_LOG_WARNINGS = createSdkWarningLogger(createLogger("ai.sdk"));

/** Resolves role -> model. Real clients are built lazily: mock mode never constructs one (FR-MOCK-01). */
export interface ModelResolver {
  readonly provider: AiProvider;
  modelId(role: LlmRole, override?: string): string;
  /** Throws in mock mode: there is no model to call. */
  languageModel(modelId: string): LanguageModel;
}

function buildRegistry(env: Env, provider: RealProvider) {
  switch (provider) {
    case "anthropic":
      return createProviderRegistry({
        anthropic: createAnthropic({ apiKey: env.ANTHROPIC_API_KEY }),
      });
    case "openai":
      return createProviderRegistry({ openai: createOpenAI({ apiKey: env.OPENAI_API_KEY }) });
    case "openrouter":
      return createProviderRegistry({
        openrouter: createOpenRouter({ apiKey: env.OPENROUTER_API_KEY }),
      });
  }
}

export function createModelResolver(env: Env): ModelResolver {
  const provider = env.AI_PROVIDER;
  let registry: ReturnType<typeof buildRegistry> | undefined;
  return {
    provider,
    modelId: (role, override) =>
      provider === "mock" ? "mock" : (override ?? modelForRole(env, role)),
    languageModel: (modelId) => {
      if (provider === "mock") throw new InternalError("The mock provider has no language model.");
      registry ??= buildRegistry(env, provider);
      return registry.languageModel(
        `${provider}:${modelId}` as Parameters<typeof registry.languageModel>[0],
      );
    },
  };
}

/**
 * The one place that knows `@ai-sdk/anthropic` option keys (ENGINE.md section 0.4): effort per
 * purpose (low for agent-model calls) and the structured-output mode per model.
 */
export function providerOptionsFor(
  provider: AiProvider,
  purpose: LlmPurpose,
  modelId: string,
): ProviderOptions | undefined {
  if (provider !== "anthropic") return undefined;
  const structuredOutputMode = ANTHROPIC_STRUCTURED_OUTPUT_MODE[modelId] ?? "auto";
  return { anthropic: { effort: PURPOSE_SETTINGS[purpose].effort, structuredOutputMode } };
}

/** System blocks with Anthropic cache breakpoints on the cacheable prefix (blocks A and B). */
export function toSystemMessages(
  blocks: readonly SystemBlock[],
  provider: AiProvider,
): SystemModelMessage[] {
  return blocks.map((block) =>
    block.cache && provider === "anthropic"
      ? {
          role: "system",
          content: block.text,
          providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
        }
      : { role: "system", content: block.text },
  );
}
