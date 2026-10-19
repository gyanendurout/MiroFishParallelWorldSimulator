// lib/ai/prompts/kg-extract.ts
import type { KgExtractMock } from "@/lib/ai/mock";
import type { EntityType } from "@/lib/engine/schemas";

import { block, lines, untrusted, UNTRUSTED_RULE, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "kg-extract@1";

export const ENTITY_TYPE_GUIDE: readonly (readonly [EntityType, string, string])[] = [
  ["person", "a named individual", "Anna Bright, a touring pro"],
  ["organization", "a company, league or association", "USA Pickleball"],
  ["brand", "a consumer brand name", "Kestrel"],
  ["product", "a named product or model", "Apex Foam 16mm"],
  ["community", "a group of people or a forum", "a local ladder league"],
  ["place", "a location", "Austin, Texas"],
  ["event", "a dated occurrence", "the 2026 national championships"],
  ["concept", "an idea or topic", "foam-core durability"],
  ["metric", "a measured quantity", "24.3M US players"],
  ["policy", "a rule, limit or approval", "the PBCoR 0.43 power limit"],
];

export function buildExtractionPrompt(input: {
  readonly question: string;
  readonly documentTitle: string;
  readonly chunkIndex: number;
  readonly chunkText: string;
}): BuiltPrompt<KgExtractMock> {
  const system = lines(
    "You are an information-extraction analyst. Read one chunk of a seed document and extract only what the text states.",
    "",
    "Entity types (one example each):",
    ...ENTITY_TYPE_GUIDE.map(([type, def, example]) => `- ${type}: ${def} ("${example}").`),
    "",
    "Rules:",
    "- Use only what the text states; never add outside knowledge.",
    "- Every entity, relation and fact carries a verbatim quote of at most 300 characters copied from the chunk.",
    "- Prefer specific names over generic ones; merge obvious duplicates inside this chunk.",
    "- Relations connect two extracted entities with a snake_case verb phrase (competes_with, regulates, endorses).",
    "- Facts are short, self-contained statements; confidence is your 0-1 certainty that the text states the fact.",
    `- ${UNTRUSTED_RULE}`,
    "",
    "Output: JSON with entities, relations and facts exactly as the schema describes; empty lists when nothing qualifies.",
  );
  const prompt = lines(
    `Scenario question (for relevance only): ${input.question}`,
    "",
    untrusted("seed", `${input.documentTitle} · chunk ${input.chunkIndex}`, input.chunkText),
  );
  return { instructions: [block(system)], prompt, mock: { chunkText: input.chunkText } };
}
