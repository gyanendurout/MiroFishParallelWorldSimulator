import { describe, expect, it } from "vitest";

import { LLM_PURPOSES } from "@/lib/engine/schemas/enums";

import { parseEnv } from "./env";
import {
  ALLOWED_MODELS,
  PURPOSE_SETTINGS,
  acceptsSampling,
  allowedModels,
  modelForRole,
  temperatureFor,
} from "./models";

describe("purpose settings (ENGINE.md section 0.4)", () => {
  it.each(LLM_PURPOSES)("%s has an explicit, positive maxOutputTokens (FR-COST-08)", (purpose) => {
    expect(PURPOSE_SETTINGS[purpose].maxOutputTokens).toBeGreaterThan(0);
    expect(PURPOSE_SETTINGS[purpose].maxOutputTokens).toBeLessThanOrEqual(6_000);
  });

  it("uses low effort for every agent-model purpose and medium otherwise", () => {
    for (const settings of Object.values(PURPOSE_SETTINGS)) {
      expect(settings.effort).toBe(settings.role === "agent" ? "low" : "medium");
    }
  });

  it("maps roles to the configured model ids", () => {
    const env = parseEnv({ AI_MODEL_AGENT: "claude-opus-5-5" });

    expect(modelForRole(env, "agent")).toBe("claude-opus-5-5");
    expect(modelForRole(env, "writer")).toBe("claude-sonnet-5-5");
    expect(ALLOWED_MODELS).toContain("claude-haiku-5-5");
    expect(allowedModels(parseEnv({ AI_MODEL_AGENT: "gpt-5-mini" }))).toContain("gpt-5-mini");
  });

  it("applies role temperatures only to purposes that use the role default", () => {
    const env = parseEnv({ AGENT_TEMPERATURE: "0.5", ANALYST_TEMPERATURE: "0.2" });

    expect(temperatureFor(env, "agent_turn")).toBe(0.5);
    expect(temperatureFor(env, "memory_summary")).toBe(0.3);
    expect(temperatureFor(env, "interview_chat")).toBe(0.8);
    expect(temperatureFor(env, "narratives")).toBe(0.2);
    expect(temperatureFor(env, "kg_extract")).toBe(0);
  });

  it("sends sampling parameters only to models that accept them (not the 5.5 models)", () => {
    expect(ALLOWED_MODELS.map(acceptsSampling)).toEqual([false, false, false]);
    expect(acceptsSampling("gpt-5-mini")).toBe(true);
  });

  it("matches the families that reject sampling as substrings, like the SDK's capability table", () => {
    const rejecting = [
      "claude-haiku-5",
      "claude-sonnet-5",
      "claude-sonnet-5-5-20261001",
      "claude-opus-5-5",
      "claude-fable-5-1",
      "claude-opus-4-7",
      "claude-opus-4-8-20260801",
      "anthropic/claude-opus-5",
    ];
    const accepting = ["claude-sonnet-4-5", "claude-opus-4-6", "claude-haiku-4-5-20251001"];

    expect(rejecting.filter(acceptsSampling)).toEqual([]);
    expect(accepting.filter((modelId) => !acceptsSampling(modelId))).toEqual([]);
  });
});
