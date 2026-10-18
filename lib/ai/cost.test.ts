import { describe, expect, it } from "vitest";

import { PRICE_TABLE, costOf, meanCost, priceFor, projectBatchCost, wouldExceedCap } from "./cost";

describe("price table and cost maths (ENGINE.md section 16)", () => {
  it("records the 2026-10-18 Anthropic list prices", () => {
    expect(PRICE_TABLE["claude-haiku-5-5"]).toEqual({
      input: 0.1,
      output: 0.5,
      cacheRead: 0.01,
      cacheWrite: 0.125,
    });
    expect(PRICE_TABLE["claude-sonnet-5-5"]).toEqual({
      input: 2,
      output: 10,
      cacheRead: 0.1,
      cacheWrite: 2.5,
    });
  });

  it("costs a typical agent turn at about $0.00022, rounded to the stored 6 decimals", () => {
    const turn = { inputTokens: 900, cacheReadTokens: 850, cacheWriteTokens: 0, outputTokens: 250 };

    expect(costOf(turn, PRICE_TABLE["claude-haiku-5-5"]!)).toBe(0.000224);
  });

  it("includes cache reads and writes", () => {
    const usage = {
      inputTokens: 0,
      cacheReadTokens: 1_000_000,
      cacheWriteTokens: 1_000_000,
      outputTokens: 0,
    };

    expect(costOf(usage, PRICE_TABLE["claude-sonnet-5-5"]!)).toBe(2.6);
  });

  it("prefers AI_MODEL_PRICES_JSON overrides and prices unknown models at the most expensive known", () => {
    const gpt = { input: 1.25, output: 10, cacheRead: 0.125 };

    expect(priceFor("gpt-5", { "gpt-5": gpt })).toEqual({
      price: { ...gpt, cacheWrite: 1.25 },
      known: true,
    });
    expect(priceFor("mystery-model")).toEqual({
      price: PRICE_TABLE["claude-opus-5-5"],
      known: false,
    });
  });

  it("projects a batch from running means and stops before a cap would be passed", () => {
    const meanTurnUsd = meanCost([0.0002, 0.0002, 0.0003, 0.0002, 0.0001], 0.001);
    const projected = projectBatchCost({
      turns: 20,
      summaries: 4,
      meanTurnUsd,
      meanSummaryUsd: 0.0001,
    });

    expect(meanCost([0.5], 0.001)).toBe(0.001);
    expect(projected).toBeCloseTo(0.0044, 10);
    expect(wouldExceedCap(1.997, projected, 2)).toBe(true);
    expect(wouldExceedCap(1.99, projected, 2)).toBe(false);
  });
});
