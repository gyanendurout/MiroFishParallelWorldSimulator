// lib/engine/agents/persona.ts
import { FIRST_NAMES, LAST_NAMES } from "@/lib/ai/mock/phrases";
import type { PersonaAgentDescription } from "@/lib/ai/prompts/persona-batch";
import {
  normalizeHandle,
  type PersonaBatch,
  type PersonaProfile,
  type PopulationSpec,
} from "@/lib/engine/schemas";
import { truncate } from "@/lib/engine/schemas/normalize";

import { PERSONA, SAMPLING } from "../constants";
import { must } from "../guards";
import { slugify, truncateWords } from "../text";
import type { SampledAgent } from "./sample";

/** PersonaProfileSchema bounds: 1–6 interests, stance text ≤ 200 code points. */
export const MAX_PERSONA_INTERESTS = 6;
export const MAX_STANCE_CHARS = 200;

type Level = "low" | "mid" | "high";
const level = (v: number): Level => (v < 0.4 ? "low" : v > 0.6 ? "high" : "mid");
const PRICE_WORDS = [
  "barely notices price",
  "rarely checks price",
  "weighs price against value",
  "watches price closely",
  "is very price-sensitive",
] as const;
const ACTIVITY_WORDS = {
  lurker: "mostly reads, rarely posts",
  occasional: "posts now and then",
  regular: "posts regularly",
  heavy: "posts many times a day",
} as const;

export function sentimentWord(s: number): string {
  if (s <= -0.6) return "very negative";
  if (s <= -0.2) return "negative";
  if (s < -0.05) return "slightly negative";
  if (s <= 0.05) return "neutral";
  if (s < 0.2) return "slightly positive";
  return s < 0.6 ? "positive" : "very positive";
}

export function intentWords(i: number): string {
  if (i < 0.2) return "is unlikely to buy";
  if (i < 0.4) return "might consider buying";
  if (i < 0.6) return "is leaning towards buying";
  return i < 0.8 ? "is likely to buy" : "is very likely to buy";
}

export function stanceWords(
  state: { readonly aware: boolean; readonly sentiment: number; readonly intent: number },
  subject: string,
): string {
  if (!state.aware) return `has not heard of ${subject} yet`;
  return `knows ${subject}, feels ${sentimentWord(state.sentiment)} about it and ${intentWords(state.intent)}`;
}

export function describeAgent(a: SampledAgent, spec: PopulationSpec): PersonaAgentDescription {
  const segment = must(
    spec.segments.find((s) => s.id === a.segmentId),
    `Segment ${a.segmentId}`,
  );
  const at = a.attributes;
  const used = [
    at.platforms.feed >= SAMPLING.platformUseThreshold ? "the Feed" : null,
    at.platforms.forum >= SAMPLING.platformUseThreshold ? "the Forum" : null,
  ].filter((p): p is string => p !== null);
  return {
    index: a.index,
    age: at.age,
    segmentId: segment.id,
    segmentName: segment.name,
    segmentDescription: segment.description,
    region: at.region,
    incomeBand: at.incomeBand,
    experience: at.experience,
    activity: ACTIVITY_WORDS[a.activityTier],
    influence: `${a.influenceTier} influence`,
    openness: level(at.ocean.o),
    conscientiousness: level(at.ocean.c),
    extraversion: level(at.ocean.e),
    agreeableness: level(at.ocean.a),
    neuroticism: level(at.ocean.n),
    persuadability:
      at.stubbornness < 0.35
        ? "easy to persuade"
        : at.stubbornness > 0.6
          ? "hard to persuade"
          : "medium to persuade",
    priceWords: PRICE_WORDS[at.priceSensitivity - 1] ?? PRICE_WORDS[2],
    platforms: used.join(" and "),
    communities: at.communities,
    interests: segment.interestTags,
    stance: stanceWords(
      { aware: a.aware, sentiment: a.baseline.sentiment, intent: a.baseline.intent },
      spec.subject.name,
    ),
    aware: a.aware,
    numbers: {
      extraversion: at.ocean.e,
      agreeableness: at.ocean.a,
      baselineSentiment: a.baseline.sentiment,
    },
  };
}

/** Deterministic fallback persona (model = "fallback"), from Phase 1's name lists and the segment description. */
export function fallbackPersona(d: PersonaAgentDescription): {
  name: string;
  handle: string;
  persona: PersonaProfile;
} {
  const first = FIRST_NAMES[d.index % FIRST_NAMES.length] ?? "Alex";
  const last = LAST_NAMES[(d.index * 7) % LAST_NAMES.length] ?? "Smith";
  const bio =
    `${first} ${last} is ${d.age} and lives in ${d.region}. ${d.segmentDescription} ${first} ${d.activity} and cares about ${d.interests.join(", ")}. ` +
    `${first} ${d.priceWords} and is ${d.persuadability}. Most talk happens in ${d.communities.join(" and ") || "general chat"}, where ${first} trades tips with other players.`;
  return {
    name: `${first} ${last}`,
    handle: normalizeHandle(`${first}${String(d.index % 100).padStart(2, "0")}`, first),
    persona: {
      bio: truncateWords(bio, PERSONA.bioMaxWords),
      voice: {
        tone: d.agreeableness === "low" ? "blunt" : "practical",
        verbosity: "medium",
        emoji: "rare",
        slang: [],
      },
      interests: [...new Set([...d.interests, "weekend games", "court etiquette"])].slice(
        0,
        MAX_PERSONA_INTERESTS,
      ),
      changeMyMind: "Hands-on time and honest reviews from players I trust.",
      stanceText: truncate(`Right now ${first} ${d.stance}.`, MAX_STANCE_CHARS),
    },
  };
}

/** Indices whose echoed age or segment differs from the sample (logged as persona.attribute_mismatch, then ignored). */
export function personaMismatches(
  batch: PersonaBatch,
  expected: readonly PersonaAgentDescription[],
): number[] {
  const byIndex = new Map(expected.map((d) => [d.index, d]));
  return batch.personas
    .filter(
      (p) =>
        p.echo.age !== byIndex.get(p.index)?.age ||
        p.echo.segmentId !== byIndex.get(p.index)?.segmentId,
    )
    .map((p) => p.index);
}

/** Interest tags = segment tags ∪ slugified persona interests, ≤ 8 (ENGINE §4.2 row 17). */
export function mergeInterestTags(
  segmentTags: readonly string[],
  interests: readonly string[],
): string[] {
  return [
    ...new Set([...segmentTags, ...interests.map((i) => slugify(i)).filter((t) => t !== "")]),
  ].slice(0, SAMPLING.maxInterestTags);
}
