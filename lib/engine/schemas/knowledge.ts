import { z } from "zod";

import { IsoDateTimeSchema } from "./common";
import { EntityTypeEnum } from "./enums";
import {
  clamp01,
  cleanText,
  looseKey,
  snakeCase,
  textList,
  truncate,
  uniqueBy,
  uniqueStrings,
} from "./normalize";

export const SourceRefSchema = z.object({
  seedDocumentId: z.uuid(),
  chunkIndex: z.int().min(0),
  quote: z.string().max(300),
});
export type SourceRef = z.infer<typeof SourceRefSchema>;

const count = z.int().min(0);
export const KnowledgeStatsSchema = z.object({
  documents: count,
  chunks: count,
  entities: count,
  relations: count,
  facts: count,
  truncatedEntities: count,
  mergedByRule: count,
  mergedByModel: count,
  extractedAt: IsoDateTimeSchema,
  costUsd: z.number().min(0),
});
export type KnowledgeStats = z.infer<typeof KnowledgeStatsSchema>;

/* ---- kg_extract (ENGINE.md section 2.2) ---- */
export const KgExtractionLLMSchema = z.object({
  entities: z.array(
    z.object({
      name: z.string(),
      type: EntityTypeEnum,
      aliases: z.array(z.string()),
      description: z.string(),
      quote: z
        .string()
        .describe("verbatim sentence fragment from the text, at most 300 characters"),
    }),
  ),
  relations: z.array(
    z.object({
      source: z.string(),
      target: z.string(),
      type: z.string().describe("snake_case verb phrase such as competes_with"),
      description: z.string(),
      quote: z.string(),
    }),
  ),
  facts: z.array(
    z.object({
      statement: z.string(),
      entities: z.array(z.string()),
      quote: z.string(),
      confidence: z.number().describe("number from 0 to 1"),
    }),
  ),
});
export type KgExtractionLLM = z.infer<typeof KgExtractionLLMSchema>;

const Name = z.string().min(1).max(120);
export const KgExtractionSchema = z.object({
  entities: z
    .array(
      z.object({
        name: Name,
        type: EntityTypeEnum,
        aliases: z.array(Name).max(6),
        description: z.string().max(300),
        quote: z.string().min(1).max(300),
      }),
    )
    .max(60),
  relations: z
    .array(
      z.object({
        source: Name,
        target: Name,
        type: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
        description: z.string().max(200),
        quote: z.string().min(1).max(300),
      }),
    )
    .max(80),
  facts: z
    .array(
      z.object({
        statement: z.string().min(1).max(300),
        entities: z.array(Name).max(6),
        quote: z.string().min(1).max(300),
        confidence: z.number().min(0).max(1),
      }),
    )
    .max(40),
});
export type KgExtraction = z.infer<typeof KgExtractionSchema>;
export interface KgExtractionContext {
  readonly chunkText: string;
}

type Quoter = (quote: string) => string | null;
type Entity = KgExtraction["entities"][number];
const name120 = (value: string): string => truncate(cleanText(value), 120);

function normalizeEntities(raw: KgExtractionLLM["entities"], quoted: Quoter): Entity[] {
  const entities = raw.flatMap((e) => {
    const quote = quoted(e.quote);
    const name = name120(e.name);
    if (!quote || !name) return [];
    const aliases = textList(e.aliases, 6, 120).filter(
      (alias) => looseKey(alias) !== looseKey(name),
    );
    return [
      { name, type: e.type, aliases, description: truncate(cleanText(e.description), 300), quote },
    ];
  });
  return uniqueBy(entities, (e) => `${e.type}:${looseKey(e.name)}`).slice(0, 60);
}

/** Loose key of every entity name and alias, mapped to the entity's canonical name. */
type Canonical = ReadonlyMap<string, string>;

function normalizeRelations(
  raw: KgExtractionLLM["relations"],
  quoted: Quoter,
  canonical: Canonical,
): KgExtraction["relations"] {
  return raw
    .flatMap((r) => {
      const quote = quoted(r.quote);
      const source = canonical.get(looseKey(r.source));
      const target = canonical.get(looseKey(r.target));
      if (!quote || !source || !target || source === target) return [];
      const description = truncate(cleanText(r.description), 200);
      const type = snakeCase(r.type) || "related_to";
      return [{ source, target, type, description, quote }];
    })
    .slice(0, 80);
}

function normalizeFacts(
  raw: KgExtractionLLM["facts"],
  quoted: Quoter,
  canonical: Canonical,
): KgExtraction["facts"] {
  return raw
    .flatMap((f) => {
      const quote = quoted(f.quote);
      const statement = truncate(cleanText(f.statement), 300);
      if (!quote || !statement) return [];
      const names = f.entities.flatMap((name) => canonical.get(looseKey(name)) ?? []);
      return [
        {
          statement,
          entities: uniqueStrings(names).slice(0, 6),
          quote,
          confidence: clamp01(f.confidence),
        },
      ];
    })
    .slice(0, 40);
}

/**
 * ENGINE.md section 2.2: an item whose quote is not in the chunk (NFKC, lowercase, collapsed
 * whitespace) is dropped as a likely hallucination; relation endpoints and fact entities must name an
 * entity of the same output and are rewritten to its canonical name.
 */
export function normalizeKgExtraction(
  raw: KgExtractionLLM,
  ctx: KgExtractionContext,
): KgExtraction {
  const chunk = looseKey(ctx.chunkText);
  const quoted: Quoter = (quote) => {
    const text = truncate(cleanText(quote), 300);
    return text !== "" && chunk.includes(looseKey(text)) ? text : null;
  };
  const entities = normalizeEntities(raw.entities, quoted);
  const canonical = new Map(
    entities.flatMap((e) => [e.name, ...e.aliases].map((n) => [looseKey(n), e.name] as const)),
  );
  return KgExtractionSchema.parse({
    entities,
    relations: normalizeRelations(raw.relations, quoted, canonical),
    facts: normalizeFacts(raw.facts, quoted, canonical),
  });
}

/* ---- kg_merge (ENGINE.md section 2.3) ---- */
export const MergeDecisionsLLMSchema = z.object({
  decisions: z.array(
    z.object({ pair: z.number().describe("pair number from the list"), same: z.boolean() }),
  ),
});
export const MergeDecisionsSchema = z.object({
  decisions: z.array(z.object({ pair: z.int().min(0), same: z.boolean() })).max(40),
});
export type MergeDecisionsLLM = z.infer<typeof MergeDecisionsLLMSchema>;
export type MergeDecisions = z.infer<typeof MergeDecisionsSchema>;
export interface MergeDecisionsContext {
  readonly pairCount: number;
}

export function normalizeMergeDecisions(
  raw: MergeDecisionsLLM,
  ctx: MergeDecisionsContext,
): MergeDecisions {
  const valid = raw.decisions.filter(
    (d) => Number.isInteger(d.pair) && d.pair >= 0 && d.pair < ctx.pairCount,
  );
  const decisions = uniqueBy(valid, (d) => String(d.pair))
    .toSorted((a, b) => a.pair - b.pair)
    .slice(0, 40);
  return MergeDecisionsSchema.parse({ decisions });
}
