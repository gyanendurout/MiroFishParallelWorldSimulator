// lib/engine/rounds/budget.ts — fit one agent turn's prompt into the input-token budget (ENGINE §11)
import { TURN } from "../constants";
import { estimateTokens } from "../text";

export type BudgetParts = {
  readonly fixedTokens: number;
  /** Seen items, best-ranked first. */
  readonly items: readonly string[];
  /** Exposure gists, newest first. */
  readonly gists: readonly string[];
  /** Notable interactions, newest first. */
  readonly interactions: readonly string[];
};
export type FittedParts = {
  readonly items: string[];
  readonly gists: string[];
  readonly interactions: string[];
  readonly tokens: number;
};

const tokensOf = (texts: readonly string[]): number =>
  texts.reduce((s, t) => s + estimateTokens(t), 0);

/** Drops entries from the end of `list` until `excess` tokens are gone (or the list is empty). */
function dropTail(
  list: readonly string[],
  excess: number,
): { readonly kept: string[]; readonly excess: number } {
  let kept = list.length;
  let left = excess;
  while (left > 0 && kept > 0) {
    left -= estimateTokens(list[kept - 1] ?? "");
    kept -= 1;
  }
  return { kept: list.slice(0, kept), excess: left };
}

/** Drops the lowest-ranked items, then the oldest gists, then interactions until ≤ 1,800 tokens; blocks A/B (in fixedTokens) are never touched. */
export function fitTurnBudget(
  parts: BudgetParts,
  budget: number = TURN.inputBudgetTokens,
): FittedParts {
  const total =
    parts.fixedTokens +
    tokensOf(parts.items) +
    tokensOf(parts.gists) +
    tokensOf(parts.interactions);
  const items = dropTail(parts.items, total - budget);
  const gists = dropTail(parts.gists, items.excess);
  const interactions = dropTail(parts.interactions, gists.excess);
  const tokens =
    parts.fixedTokens + tokensOf(items.kept) + tokensOf(gists.kept) + tokensOf(interactions.kept);
  return { items: items.kept, gists: gists.kept, interactions: interactions.kept, tokens };
}
