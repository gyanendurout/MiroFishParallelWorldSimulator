import { z } from "zod";

import { HandleSchema, SignedUnitSchema, SlugSchema, UnitSchema } from "./common";
import { ExperienceLevelEnum, type Platform } from "./enums";
import {
  clampSigned,
  cleanText,
  codePointLength,
  foldAccents,
  slugList,
  textList,
  truncate,
  truncateAtWord,
  truncateWords,
  uniqueBy,
} from "./normalize";

/* ---- stored agent documents (DATA_MODEL.md section 5) ---- */
export const AgentAttributesSchema = z.object({
  segmentId: z.string().nullable(),
  isSkeptic: z.boolean(),
  age: z.int().min(16).max(90),
  region: z.string().min(1).max(40),
  incomeBand: z.string().min(1).max(40),
  experience: ExperienceLevelEnum,
  platforms: z.object({ feed: UnitSchema, forum: UnitSchema }),
  ocean: z.object({ o: UnitSchema, c: UnitSchema, e: UnitSchema, a: UnitSchema, n: UnitSchema }),
  stubbornness: z.number().min(0.1).max(0.9),
  priceSensitivity: z.int().min(1).max(5),
  brandAffinity: z.record(z.string(), SignedUnitSchema),
  communities: z.array(SlugSchema).max(3),
  interestTags: z.array(SlugSchema).max(8),
  outDegreeTarget: z.int().min(0).max(60),
});
export type AgentAttributes = z.infer<typeof AgentAttributesSchema>;

export const VERBOSITIES = ["terse", "medium", "chatty"] as const;
export const EMOJI_USE = ["none", "rare", "frequent"] as const;
export const PersonaVoiceSchema = z.object({
  tone: z.string().max(40),
  verbosity: z.enum(VERBOSITIES),
  emoji: z.enum(EMOJI_USE),
  slang: z.array(z.string().min(1).max(30)).max(5),
});
export type PersonaVoice = z.infer<typeof PersonaVoiceSchema>;
export const PersonaProfileSchema = z.object({
  bio: z.string().min(1).max(800),
  voice: PersonaVoiceSchema,
  interests: z.array(z.string().min(1).max(60)).min(1).max(6),
  changeMyMind: z.string().max(200),
  stanceText: z.string().max(200),
});
export type PersonaProfile = z.infer<typeof PersonaProfileSchema>;

export const AgentBaselineSchema = z.object({
  awareness: UnitSchema,
  sentiment: SignedUnitSchema,
  intent: UnitSchema,
  confidence: UnitSchema,
  stanceText: z.string().max(200),
});
export type AgentBaseline = z.infer<typeof AgentBaselineSchema>;

/* ---- persona_batch (ENGINE.md section 4.3) ---- */
export const PersonaBatchLLMSchema = z.object({
  personas: z.array(
    z.object({
      index: z.number().describe("the agent index given in the request"),
      echo: z.object({ age: z.number(), segmentId: z.string() }),
      name: z.string(),
      handle: z.string().describe("3-20 lowercase letters, digits or underscores"),
      bio: z.string().describe("40 to 90 words, third person"),
      voice: z.object({
        tone: z.string(),
        verbosity: z.enum(VERBOSITIES),
        emoji: z.enum(EMOJI_USE),
        slang: z.array(z.string()),
      }),
      interests: z.array(z.string()),
      changeMyMind: z.string(),
      stanceText: z.string(),
    }),
  ),
});
export type PersonaBatchLLM = z.infer<typeof PersonaBatchLLMSchema>;

export const PersonaSchema = PersonaProfileSchema.extend({
  index: z.int().min(0),
  echo: z.object({ age: z.number(), segmentId: z.string() }),
  name: z.string().min(2).max(60),
  handle: HandleSchema,
  interests: z.array(z.string().min(1).max(60)).min(3).max(6),
});
export const PersonaBatchSchema = z.object({ personas: z.array(PersonaSchema) });
export type Persona = z.infer<typeof PersonaSchema>;
export type PersonaBatch = z.infer<typeof PersonaBatchSchema>;
export interface PersonaBatchContext {
  /** The requested agents; `fallbackInterests` (segment tags) pad interests to three. */
  readonly agents: readonly {
    readonly index: number;
    readonly fallbackInterests: readonly string[];
  }[];
}

/** The [a-z0-9_] form of one handle candidate, accents folded, at most 20 characters. */
function handleBase(text: string): string {
  return foldAccents(text)
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);
}

/**
 * `@` + 3-20 of [a-z0-9_] from the first candidate that leaves any character (the model's handle,
 * then the fallbacks); uniqueness across the world is the sampler's job (suffix _2, _3).
 */
export function normalizeHandle(raw: string, ...fallbacks: readonly string[]): string {
  const base = [raw, ...fallbacks].map(handleBase).find((candidate) => candidate !== "") ?? "";
  return `@${base.padEnd(3, "0")}`;
}

/** Fillers after the segment's tags when a persona names fewer than three interests. */
const INTEREST_FILLERS = ["local news", "community", "everyday life"] as const;
const MIN_INTERESTS = 3;
const MAX_INTERESTS = 6;
const INTEREST_CHARS = 60;

/** The persona's own interests (at most 6); fewer than 3 are padded with segment tags, then fillers. */
function personaInterests(own: readonly string[], segmentTags: readonly string[]): string[] {
  const interests = textList(own, MAX_INTERESTS, INTEREST_CHARS);
  return interests.length >= MIN_INTERESTS
    ? interests
    : textList([...interests, ...segmentTags, ...INTEREST_FILLERS], MIN_INTERESTS, INTEREST_CHARS);
}

/** Unknown or duplicate indices are dropped; missing ones are re-requested by the caller. */
export function normalizePersonaBatch(
  raw: PersonaBatchLLM,
  ctx: PersonaBatchContext,
): PersonaBatch {
  const wanted = new Map(ctx.agents.map((agent) => [agent.index, agent.fallbackInterests]));
  const personas = uniqueBy(
    raw.personas.filter((p) => Number.isInteger(p.index) && wanted.has(p.index)),
    (p) => String(p.index),
  ).map((p) => {
    const cleaned = truncate(cleanText(p.name), 60);
    const name = codePointLength(cleaned) >= 2 ? cleaned : `Member ${p.index}`;
    return {
      index: p.index,
      echo: { age: p.echo.age, segmentId: cleanText(p.echo.segmentId) },
      name,
      handle: normalizeHandle(p.handle, name, `member_${p.index}`),
      bio:
        truncate(truncateWords(cleanText(p.bio), 90), 800) ||
        `${name} is a member of this community.`,
      voice: {
        tone: truncate(cleanText(p.voice.tone), 40),
        verbosity: p.voice.verbosity,
        emoji: p.voice.emoji,
        slang: textList(p.voice.slang, 5, 30),
      },
      interests: personaInterests(p.interests, wanted.get(p.index) ?? []),
      changeMyMind: truncate(cleanText(p.changeMyMind), 200),
      stanceText: truncate(cleanText(p.stanceText), 200),
    };
  });
  return PersonaBatchSchema.parse({ personas });
}

/* ---- seed_posts (ENGINE.md section 5.4) ---- */
export const SeedPostBatchLLMSchema = z.object({
  posts: z.array(
    z.object({
      ref: z.number().describe("the post number given in the request"),
      content: z.string(),
      topics: z.array(z.string()),
      sentiment: z.number().describe("-1 to 1"),
    }),
  ),
});
export type SeedPostBatchLLM = z.infer<typeof SeedPostBatchLLMSchema>;
export const SeedPostBatchSchema = z.object({
  posts: z.array(
    z.object({
      ref: z.int().min(0),
      content: z.string().min(1).max(800),
      topics: z.array(SlugSchema).max(5),
      sentiment: SignedUnitSchema,
    }),
  ),
});
export type SeedPostBatch = z.infer<typeof SeedPostBatchSchema>;
export interface SeedPostBatchContext {
  readonly posts: readonly { readonly ref: number; readonly platform: Platform }[];
}

export const PLATFORM_CHAR_LIMITS = { feed: 280, forum: 800 } as const satisfies Record<
  Platform,
  number
>;

export function normalizeSeedPostBatch(
  raw: SeedPostBatchLLM,
  ctx: SeedPostBatchContext,
): SeedPostBatch {
  const platforms = new Map(ctx.posts.map((p) => [p.ref, p.platform]));
  const posts = uniqueBy(raw.posts, (p) => String(p.ref)).flatMap((p) => {
    const platform = platforms.get(p.ref);
    const content = platform
      ? truncateAtWord(cleanText(p.content), PLATFORM_CHAR_LIMITS[platform])
      : "";
    if (!platform || content === "") return [];
    return [
      { ref: p.ref, content, topics: slugList(p.topics, 5), sentiment: clampSigned(p.sentiment) },
    ];
  });
  return SeedPostBatchSchema.parse({ posts });
}
