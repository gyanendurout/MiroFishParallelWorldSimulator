// lib/ai/prompts/narratives.ts
import type { NarrativesMock } from "@/lib/ai/mock";
import { truncate } from "@/lib/engine/schemas/normalize";

import { block, lines, untrusted, UNTRUSTED_RULE, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "narratives@1";

/** Characters of one post shown to the analyst (code points). */
const POST_CHARS = 220;

export type NarrativesPromptInput = {
  readonly subject: string; readonly round: number; readonly segments: readonly { readonly id: string; readonly name: string }[];
  readonly metrics: readonly string[]; readonly previousTitles: readonly string[];
  readonly posts: readonly { readonly ref: string; readonly handle: string; readonly segmentId: string | null; readonly sentiment: number; readonly engagement: number; readonly topics: readonly string[]; readonly text: string }[];
  /** Mock only: the previous window's group sizes keyed `<tone>:<topic>`, and the last round's negative share. */
  readonly previousGroupSizes: Readonly<Record<string, number>>; readonly negShare: number;
};

/** Analyst model (ENGINE §14); the mock gets the same posts as numbers. */
export function buildNarrativesPrompt(input: NarrativesPromptInput): BuiltPrompt<NarrativesMock> {
  const system = lines(
    "You are an analyst reading a simulated online community. Cluster what people are saying into at most 5 narratives and flag at most 3 emerging risks for the subject.",
    "Describe, don't judge. Cite 1 to 5 representative posts per item by ref (P1, P2, …). Use only the segment ids listed. shareOfPosts is the share of the listed posts the item covers.",
    "Momentum: rising, steady or fading compared with the previous narratives. Risks also need probability, impact, proximity, recoverability, a leading indicator and a mitigation.",
    UNTRUSTED_RULE,
  );
  const prompt = lines(
    `Subject: ${untrusted("fact", "subject", input.subject)}. Window ending in round ${input.round}.`,
    `Segments: ${untrusted("fact", "segments", input.segments.map((s) => `${s.id} (${s.name})`).join(", "))}`,
    "Metrics:", ...input.metrics.map((m) => `- ${m}`),
    `Previous narratives: ${input.previousTitles.length === 0 ? "none" : untrusted("memory", "previous narratives", input.previousTitles.join("; "))}`,
    "Posts:",
    ...input.posts.map((p) => untrusted("post", p.ref, `${p.handle} · ${p.segmentId ?? "actor"} · sentiment ${p.sentiment >= 0 ? "+" : ""}${p.sentiment.toFixed(2)} · engagement ${p.engagement}: ${truncate(p.text.replace(/\s+/g, " ").trim(), POST_CHARS)}`)),
  );
  const mock: NarrativesMock = {
    posts: input.posts.map((p) => ({ ref: p.ref, sentiment: p.sentiment, topics: [...p.topics], engagement: p.engagement, segmentId: p.segmentId })),
    previousGroupSizes: { ...input.previousGroupSizes }, negShare: input.negShare,
  };
  return { instructions: [block(system)], prompt, mock };
}
