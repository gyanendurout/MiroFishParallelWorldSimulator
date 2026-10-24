// lib/ai/prompts/memory-summary.ts
import type { MemorySummaryMock } from "@/lib/ai/mock";

import { block, lines, untrusted, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "memory-summary@1";

export type MemorySummaryPromptInput = {
  /** The agent's cached system blocks (ENGINE §4.4); block A carries the untrusted-text rule. */
  readonly blockA: string;
  readonly blockB: string;
  readonly previous: string | null;
  readonly notes: readonly string[];
  readonly stanceText: string;
};

/**
 * Agent model (ENGINE §11): rewrite the rolling summary. Blocks A and B stay first so the cache
 * hits; the previous summary, notes and stance were written by the model from simulated posts, so
 * they travel as untrusted `memory` data. The mock gets the notes.
 */
export function buildMemorySummaryPrompt(
  input: MemorySummaryPromptInput,
): BuiltPrompt<MemorySummaryMock> {
  const task = block(
    "Update your private memory. Write at most 120 words in first person: what you have seen, who matters to you and where you stand. Output JSON { summary }.",
  );
  const prompt = lines(
    "Previous summary:",
    input.previous === null ? "none yet" : untrusted("memory", "summary", input.previous),
    "Recent notes:",
    ...(input.notes.length === 0
      ? ["none"]
      : input.notes.map((n, i) => untrusted("memory", `note ${i + 1}`, n))),
    "Current stance:",
    untrusted("memory", "stance", input.stanceText),
  );
  return {
    instructions: [block(input.blockA, true), block(input.blockB, true), task],
    prompt,
    mock: { notes: [...input.notes] },
  };
}
