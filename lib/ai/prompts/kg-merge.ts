// lib/ai/prompts/kg-merge.ts
import type { KgMergeMock } from "@/lib/ai/mock";

import { block, lines, untrusted, UNTRUSTED_RULE, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "kg-merge@2";

export type MergeSide = {
  readonly name: string;
  readonly normalizedName: string;
  readonly type: string;
  readonly aliases: readonly string[];
};

/** Pairs of one call are numbered 0..n-1 (the mock and normalizeMergeDecisions use the same local numbers). */
export function buildMergePrompt(input: {
  readonly pairs: readonly { readonly a: MergeSide; readonly b: MergeSide }[];
}): BuiltPrompt<KgMergeMock> {
  const system = lines(
    "You decide whether two extracted names refer to the same real-world entity.",
    "Answer same = true only when they clearly denote the same entity; two products of one brand are different entities.",
    UNTRUSTED_RULE,
    'Each pair is one <untrusted> block; its pair number N is in ref="pair N".',
    "Output: JSON { decisions: [{ pair, same }] } with exactly one decision per pair number.",
  );
  const side = (s: MergeSide): string =>
    `${s.name} (${s.type}${s.aliases.length > 0 ? `; aliases: ${s.aliases.join(", ")}` : ""})`;
  const prompt = input.pairs
    .map((p, i) => untrusted("seed", `pair ${i}`, `A: ${side(p.a)} | B: ${side(p.b)}`))
    .join("\n");
  return {
    instructions: [block(system)],
    prompt,
    mock: { pairs: input.pairs.map((p) => ({ a: p.a.normalizedName, b: p.b.normalizedName })) },
  };
}
