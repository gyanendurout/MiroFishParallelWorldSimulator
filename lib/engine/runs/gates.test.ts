// lib/engine/runs/gates.test.ts
import { describe, expect, it } from "vitest";

import { priceFor } from "@/lib/ai/cost";

import { isStopped, narrativeRounds, narrativesUsd, stepsPlanned, summaryUsd, turnUsd } from "./gates";

describe("gates (ENGINE §16.3–§16.5)", () => {
  it("prices one turn, summary and narrative call from the table", () => {
    const haiku = priceFor("claude-haiku-5-5").price;
    expect(turnUsd(haiku)).toBeCloseTo((850 * 0.01 + 900 * 0.1 + 250 * 0.5) / 1e6, 12); // $0.0002235
    expect(summaryUsd(haiku)).toBeCloseTo((600 * 0.1 + 150 * 0.5) / 1e6, 12);
    expect(narrativesUsd(priceFor("claude-sonnet-5-5").price)).toBeCloseTo((9000 * 2 + 1500 * 10) / 1e6, 12);
  });

  it("plans 2 + Σ(2 + B_r) + K steps and lists the narrative rounds", () => {
    expect(stepsPlanned({ batchesPerRound: Array.from({ length: 30 }, () => 6), narrativeSteps: 8 })).toBe(250);
    expect(narrativeRounds(16, 4)).toEqual([4, 8, 12, 16]);
    expect(narrativeRounds(3, 4)).toEqual([3]);
    expect(narrativeRounds(10, 4)).toEqual([4, 8, 10]);
  });

  it("treats cancelled or non-running runs as stopped", () => {
    expect([isStopped({ status: "running", cancelRequested: false, dispatchCount: 1 }), isStopped({ status: "running", cancelRequested: true, dispatchCount: 1 }), isStopped({ status: "cancelled", cancelRequested: false, dispatchCount: 1 })]).toEqual([false, true, true]);
  });
});
