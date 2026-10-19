// lib/engine/calls.test.ts
import { describe, expect, it } from "vitest";

import { getEnv } from "@/lib/config/env";

import { callSettings, pad2, roundStepPrefix, stepNames } from "./calls";

describe("step names (API §6.3)", () => {
  it("pads numbers to two digits and builds every documented name", () => {
    expect(pad2(7)).toBe("07");
    expect(stepNames.extractBatch(3)).toBe("extract-batch-03");
    expect(stepNames.agentsBatch(4)).toBe("agents-batch-04");
    expect(stepNames.roundEvents(7)).toBe("round-07-events");
    expect(stepNames.roundBatch(7, 2)).toBe("round-07-batch-02");
    expect(stepNames.roundSettle(7)).toBe("round-07-settle");
    expect(stepNames.roundNarratives(8)).toBe("round-08-narratives");
    expect(stepNames.section("verdict")).toBe("section-verdict");
    expect(stepNames.panelBatch(1)).toBe("batch-01");
    expect(stepNames.roundBatch(7, 2).startsWith(roundStepPrefix(7))).toBe(true);
  });
});

describe("callSettings (ENGINE §0.4 via lib/config/models)", () => {
  it("takes the output cap and temperature from the purpose, and a run's model override", () => {
    expect(callSettings(getEnv(), "agent_turn")).toEqual({
      maxOutputTokens: 700,
      temperature: 0.9,
    });
    expect(callSettings(getEnv(), "kg_extract", "claude-opus-5-5")).toEqual({
      maxOutputTokens: 4000,
      temperature: 0,
      modelId: "claude-opus-5-5",
    });
  });
});
