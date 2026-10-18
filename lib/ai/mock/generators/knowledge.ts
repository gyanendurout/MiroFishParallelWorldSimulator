import type { EntityType } from "@/lib/engine/schemas/enums";
import type { KgExtractionLLM, MergeDecisionsLLM } from "@/lib/engine/schemas/knowledge";

import type { KgExtractMock, KgMergeMock } from "../contexts";

const STOP_WORDS = new Set([
  "The",
  "A",
  "An",
  "In",
  "On",
  "At",
  "It",
  "Its",
  "This",
  "That",
  "As",
  "For",
  "But",
  "And",
  "Or",
  "If",
  "We",
  "Our",
  "They",
  "Their",
  "There",
  "When",
  "With",
]);
const PHRASE = /\b[A-Z][A-Za-z0-9&'-]*(?:\s+[A-Z][A-Za-z0-9&'-]*){0,2}/g;

const sentencesOf = (text: string): string[] =>
  text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

/** Capitalised 1-3 word sequences, without a leading stop word. */
function candidates(text: string): string[] {
  return [...text.matchAll(PHRASE)]
    .map((m) => m[0].split(/\s+/))
    .map((words) => (STOP_WORDS.has(words[0] ?? "") ? words.slice(1) : words))
    .filter((words) => words.length > 0 && !(words.length === 1 && STOP_WORDS.has(words[0] ?? "")))
    .map((words) => words.join(" "));
}

function typeOf(name: string, sentence: string): EntityType {
  if (/\b(Inc|Co|Corp|League|Association)\b/.test(name)) return "organization";
  if (/\$|\bprice\b|\bpaddle\b/i.test(sentence) || /\d/.test(name)) return "product";
  if (/\b(rule|limit|approval)\b/i.test(sentence)) return "policy";
  return "concept";
}

/** ENGINE.md section 19 `kg_extract`: a pure function of the chunk text. */
export function mockKgExtract(ctx: KgExtractMock): KgExtractionLLM {
  const sentences = sentencesOf(ctx.chunkText);
  const counts = candidates(ctx.chunkText).reduce<Map<string, number>>(
    (map, name) => map.set(name, (map.get(name) ?? 0) + 1),
    new Map(),
  );
  const names = [...counts]
    .filter(([, n]) => n >= 2)
    .map(([name]) => name)
    .toSorted();
  const firstSentence = (name: string): string => sentences.find((s) => s.includes(name)) ?? name;
  const entities = names.map((name) => ({
    name,
    type: typeOf(name, firstSentence(name)),
    aliases: [],
    description: `Mentioned ${counts.get(name) ?? 0} times in the seeds.`,
    quote: firstSentence(name).slice(0, 300),
  }));
  const relations = sentences
    .flatMap((s) => {
      const inSentence = names.filter((n) => s.includes(n));
      return inSentence.flatMap((a, i) =>
        inSentence.slice(i + 1).map((b) => ({
          source: a,
          target: b,
          type: "related_to",
          description: "",
          quote: s.slice(0, 300),
        })),
      );
    })
    .slice(0, 20);
  const facts = sentences
    .filter((s) => /\d|\$/.test(s))
    .slice(0, 10)
    .map((s) => ({
      statement: s.slice(0, 300),
      entities: names.filter((n) => s.includes(n)),
      quote: s.slice(0, 300),
      confidence: 0.7,
    }));
  return { entities, relations, facts };
}

const trigrams = (text: string): Set<string> => {
  const padded = `  ${text.toLowerCase()} `;
  return new Set(
    Array.from({ length: Math.max(0, padded.length - 2) }, (_, i) => padded.slice(i, i + 3)),
  );
};

/** Jaccard similarity of character trigrams, pg_trgm style (ENGINE.md section 2.3). */
export function trigramSimilarity(a: string, b: string): number {
  const ta = trigrams(a);
  const tb = trigrams(b);
  const shared = [...ta].filter((t) => tb.has(t)).length;
  const union = ta.size + tb.size - shared;
  return union === 0 ? 0 : shared / union;
}

/** ENGINE.md section 19 `kg_merge`: same = trigram similarity >= 0.75. */
export function mockKgMerge(ctx: KgMergeMock): MergeDecisionsLLM {
  return {
    decisions: ctx.pairs.map((pair, i) => ({
      pair: i,
      same: trigramSimilarity(pair.a, pair.b) >= 0.75,
    })),
  };
}
