import type { ModelPrice } from "@/lib/config/env";

/** USD per million tokens, including the cache-write price (ENGINE.md section 16.2). */
export interface TokenPrice extends ModelPrice {
  readonly cacheWrite: number;
}

/**
 * The model price table (ENGINE.md section 16.2), single source: USD per million tokens, Anthropic
 * list prices recorded 2026-10-18, 5-minute cache writes. Other providers' models come from
 * AI_MODEL_PRICES_JSON; an unknown model is costed at the most expensive known price.
 */
export const PRICE_TABLE_VERSION = "anthropic-2026-10-18";
export const PRICE_TABLE: Readonly<Record<string, TokenPrice>> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
};

export interface TokenUsage {
  /** Uncached input tokens. */
  readonly inputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  /** Includes reasoning tokens. */
  readonly outputTokens: number;
}

const weight = (price: TokenPrice): number => price.input + price.output;

/** AI_MODEL_PRICES_JSON has no cache-write price: those providers bill cache writes as input. */
const withCacheWrite = (price: ModelPrice): TokenPrice => ({ ...price, cacheWrite: price.input });

/** Price of a model: overrides first, then the table, else the most expensive known (`known: false`). */
export function priceFor(
  model: string,
  overrides: Readonly<Record<string, ModelPrice>> = {},
): { readonly price: TokenPrice; readonly known: boolean } {
  const extra = Object.fromEntries(
    Object.entries(overrides).map(([id, p]) => [id, withCacheWrite(p)]),
  );
  const table: Readonly<Record<string, TokenPrice>> = { ...PRICE_TABLE, ...extra };
  const exact = table[model];
  if (exact) return { price: exact, known: true };
  const priciest = Object.values(table).reduce((top, p) => (weight(p) > weight(top) ? p : top));
  return { price: priciest, known: false };
}

/** cost = (input * p_in + cacheRead * p_cr + cacheWrite * p_cw + output * p_out) / 10^6, 6 decimals. */
export function costOf(usage: TokenUsage, price: TokenPrice): number {
  const micro =
    usage.inputTokens * price.input +
    usage.cacheReadTokens * price.cacheRead +
    usage.cacheWriteTokens * price.cacheWrite +
    usage.outputTokens * price.output;
  return Math.round(micro) / 1e6;
}

/** Running mean of recorded call costs; the estimate value until `minSamples` calls exist (ENGINE.md 16.4). */
export function meanCost(costs: readonly number[], estimateUsd: number, minSamples = 5): number {
  if (costs.length < minSamples) return estimateUsd;
  return costs.reduce((sum, c) => sum + c, 0) / costs.length;
}

/** ENGINE.md section 16.4: projected = calls in the batch x mean turn + pending summaries x mean summary. */
export function projectBatchCost(input: {
  readonly turns: number;
  readonly summaries: number;
  readonly meanTurnUsd: number;
  readonly meanSummaryUsd: number;
}): number {
  return input.turns * input.meanTurnUsd + input.summaries * input.meanSummaryUsd;
}

/** True when spending `projectedUsd` on top of `spentUsd` would pass the cap. */
export function wouldExceedCap(spentUsd: number, projectedUsd: number, capUsd: number): boolean {
  return spentUsd + projectedUsd > capUsd;
}
