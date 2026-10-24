import { describe, expect, it } from "vitest";

import type { RunConfig } from "@/lib/engine/schemas";

import { estimateFromTiers, estimateRunGroupForSize, expectedTierCounts } from "./estimate";

const config: RunConfig = {
  schedule: { kind: "preset", preset: "launch-week" }, replicas: 3, maxActivePerRound: 40, preset: "standard", maxCostUsd: 2, maxGroupCostUsd: 10, narrativeEvery: 4,
  models: { agent: "claude-haiku-5-5", analyst: "claude-sonnet-5-5", writer: "claude-sonnet-5-5" },
};
const at = new Date("2026-10-18T12:00:00.000Z");

describe("estimateRunGroup (ENGINE §16.3, D25)", () => {
  it("models 80 agents (40/24/12/4) plus 4 heavy overlay actors before a world exists", () => {
    expect(expectedTierCounts(80)).toEqual({ lurker: 40, occasional: 24, regular: 12, heavy: 8 });
  });

  it("prices the default config: ≈ 379 turns, $0.236 per replica, $0.442 report, 7.5 min", () => {
    const e = estimateRunGroupForSize({ agents: 80, config, reportTemplate: "launch_pricing_memo", maxConcurrentRuns: 3, at });
    expect(e.usd.perReplica).toBeCloseTo(0.2365, 4);
    expect(e.usd.group).toBeCloseTo(3 * e.usd.perReplica, 5);
    expect(e.usd.report).toBeCloseTo(0.442, 6);
    expect([e.analystCalls, e.writerCalls, e.wallClockMinutes, e.priceTableVersion, e.computedAt]).toEqual([12, 13, 7.5, "anthropic-2026-10-18", at.toISOString()]);
    expect(e.cachedInputTokens / (3 * 850)).toBeCloseTo(379.3, 1); // turns per replica
  });

  it("caps turns per round at maxActivePerRound", () => {
    const capped = estimateFromTiers({ tiers: { lurker: 0, occasional: 0, regular: 0, heavy: 300 }, agentsInWorld: 300, config: { ...config, maxActivePerRound: 10 }, sections: 12, maxConcurrentRuns: 3, at });
    expect(capped.cachedInputTokens).toBe(3 * 16 * 10 * 850);
  });

  it("prices a model from overrides instead of the table, and rises with the price", () => {
    const base = estimateRunGroupForSize({ agents: 20, config, reportTemplate: "launch_pricing_memo", maxConcurrentRuns: 3, at });
    const dear = estimateRunGroupForSize({ agents: 20, config, reportTemplate: "launch_pricing_memo", maxConcurrentRuns: 3, at, priceOverrides: { "claude-haiku-5-5": { input: 1, output: 5, cacheRead: 0.1 } } });
    expect(dear.usd.perReplica).toBeGreaterThan(base.usd.perReplica);
    expect(dear.usd.report).toBe(base.usd.report);
  });
});
