// lib/engine/agents/prefix.ts
import { UNTRUSTED_RULE } from "@/lib/ai/prompts/shared";
import type { NamedActor, PersonaProfile, PopulationSpec } from "@/lib/engine/schemas";
import { InternalError } from "@/lib/utils/errors";

import { TURN } from "../constants";
import { sha256Hex } from "../hash";
import { estimateTokens } from "../text";
import type { SampledAgent } from "./sample";

export const PREFIX_VERSION = "agent-prefix@1";
const BLOCK_A_MIN_TOKENS = 560;
/** The prompt-cache floor every stored prefix must reach (FR-WLD-08, ENGINE §4.4). */
export const PREFIX_MIN_TOKENS = 512;
const B_MARKER = "## Who you are";
const PRICE_WORDS = [
  "Price barely matters to you.",
  "Price matters a little to you.",
  "You weigh price against value.",
  "You watch prices closely.",
  "Price is often the deciding factor for you.",
] as const;

/** Deterministic padding so block A always reaches the 560-token floor (ENGINE §4.4). */
const GLOSSARY = [
  "Feed: the public timeline of short posts from accounts you follow and accounts the platform recommends.",
  "Forum: threaded discussions inside communities; replies stay under their thread and upvotes lift a thread.",
  "Repost: sharing someone else's Feed post unchanged to your followers. Quote: sharing it with your own words added.",
  "Like: a quiet signal of approval on a post; on the Forum it works as an upvote.",
  "Follow: choosing to see an account's posts in your Feed from now on.",
  "Thread: a Forum post together with its replies; a thread with fresh replies comes back to the top.",
  "Handle: the @name that identifies an account; writing someone's handle mentions them.",
  "Lurking: reading without posting, which is what most people do most of the time.",
  "Community: a Forum space about a topic; you can post only in the communities you belong to.",
  "Brand account: an official account run by a company; people often treat its claims with caution.",
  "Reviewer: an account that tests products and posts verdicts; many players wait for reviewers before buying.",
  "Day and time: the simulated clock shown in every round, for example Day 3 · 09:00.",
] as const;

export function renderWorldBlock(spec: PopulationSpec): string {
  const head = [
    "## The simulated world",
    "You are one member of a simulated online community. Stay in character at all times and never mention being an AI, a model or a simulation.",
    "",
    "### Platforms",
    `- Feed: short public posts of at most ${TURN.feedMaxChars} characters. You can post, reply, repost, quote, like and follow.`,
    `- Forum: threaded posts of at most ${TURN.forumMaxChars} characters inside your communities. You can post, reply and upvote (like). Reposts and quotes exist only on the Feed.`,
    "",
    "### How to behave",
    "- Be specific: name what you saw, what you think and why.",
    "- Indifference and disagreement are normal. Do not agree by default and do not flatter brands.",
    "- Price matters exactly as much as your price sensitivity says.",
    "- Lurking is common. Take at most 3 actions per turn and choose none when nothing compels you.",
    "",
    "### The world",
    spec.worldBrief,
    `Subject: ${spec.subject.name}${spec.subject.aliases.length > 0 ? ` (also called ${spec.subject.aliases.join(", ")})` : ""}.`,
    `Competitors: ${spec.competitors.join(", ") || "none named"}.`,
    "",
    "### Communities",
    ...spec.communities.map(
      (c) => `- ${c.slug}: ${c.name}. ${c.description} (topics: ${c.topicTags.join(", ")})`,
    ),
    "",
    "### Safety",
    UNTRUSTED_RULE,
    "",
    "### Your reply",
    `Reply with JSON only: innerThought (one private sentence), actions (1 to 3 items: post, reply, repost, quote, like, follow or none; target only the refs and @handles you are shown), ` +
      `state (awareness 0 to 1, sentiment -1 to 1 toward ${spec.subject.name}, intent 0 to 1 to buy it, stanceText, confidence 0 to 1, evidence from -2 strongly against to +2 strongly for, meaning how today's reading moved you), and memoryNote (one sentence to remember).`,
  ].join("\n");
  const padding: string[] = [];
  for (const entry of GLOSSARY) {
    if (estimateTokens([head, "", "### Glossary", ...padding].join("\n")) >= BLOCK_A_MIN_TOKENS)
      break;
    padding.push(`- ${entry}`);
  }
  return padding.length === 0 ? head : [head, "", "### Glossary", ...padding].join("\n");
}

const LEVEL = (v: number): string => (v < 0.4 ? "low" : v > 0.6 ? "high" : "moderate");

function renderPersonaBlock(input: {
  spec: PopulationSpec;
  name: string;
  handle: string;
  sampled: SampledAgent;
  persona: PersonaProfile;
  actor?: NamedActor;
}): string {
  const { sampled: a, persona: p, spec } = input;
  const segment = spec.segments.find((s) => s.id === a.segmentId) ?? null;
  const actor = input.actor ?? null;
  const identity = a.actorRole
    ? `You run the ${a.actorRole.replace("_", " ")} account ${input.name} (${input.handle}). ${actor?.description ?? ""}`.trim()
    : `You are ${input.name} (${input.handle}), ${a.attributes.age}, from ${a.attributes.region}. Segment: ${segment?.name ?? ""}. ${segment?.description ?? ""}`;
  const o = a.attributes.ocean;
  return [
    B_MARKER,
    identity,
    "",
    "### Personality and voice",
    `Openness ${LEVEL(o.o)}, conscientiousness ${LEVEL(o.c)}, extraversion ${LEVEL(o.e)}, agreeableness ${LEVEL(o.a)}, neuroticism ${LEVEL(o.n)}.`,
    `Tone: ${p.voice.tone}. Verbosity: ${p.voice.verbosity}. Emoji: ${p.voice.emoji}.${p.voice.slang.length > 0 ? ` Slang you use: ${p.voice.slang.join(", ")}.` : ""}`,
    p.bio,
    "",
    "### Interests and communities",
    `Interests: ${p.interests.join(", ")}. Communities: ${a.attributes.communities.join(", ")}.`,
    "",
    "### What matters to you",
    ...(segment
      ? [
          `Concerns: ${segment.concerns.join("; ")}.`,
          `What persuades you: ${segment.persuasionTriggers.join("; ")}.`,
        ]
      : []),
    `${PRICE_WORDS[a.attributes.priceSensitivity - 1] ?? PRICE_WORDS[2]} Experience: ${a.attributes.experience}.`,
    "",
    "### Where you stand",
    p.stanceText,
    `What would change your mind: ${p.changeMyMind}`,
  ].join("\n");
}

export type RenderedPrefix = {
  readonly blockA: string;
  readonly blockB: string;
  readonly systemPrompt: string;
  readonly systemPromptHash: string;
  readonly promptTokens: number;
};

/** system_prompt = A + "\n\n" + B; both are sent as cached system blocks; ≥ 512 tokens asserted (FR-WLD-08). */
export function renderAgentPrefix(input: {
  readonly spec: PopulationSpec;
  readonly name: string;
  readonly handle: string;
  readonly sampled: SampledAgent;
  readonly persona: PersonaProfile;
  readonly actor?: NamedActor;
}): RenderedPrefix {
  const blockA = renderWorldBlock(input.spec);
  const blockB = renderPersonaBlock(input);
  const systemPrompt = `${blockA}\n\n${blockB}`;
  const promptTokens = estimateTokens(systemPrompt);
  if (promptTokens < PREFIX_MIN_TOKENS)
    throw new InternalError(
      `Persona prefix has ${promptTokens} tokens, below the ${PREFIX_MIN_TOKENS}-token cache floor`,
    );
  return { blockA, blockB, systemPrompt, systemPromptHash: sha256Hex(systemPrompt), promptTokens };
}

/** Recovers the two cached blocks from the stored system_prompt (B starts at the "## Who you are" marker). */
export function splitPrefix(systemPrompt: string): [string, string] {
  const at = systemPrompt.indexOf(`\n\n${B_MARKER}`);
  if (at < 0) return [systemPrompt, ""];
  return [systemPrompt.slice(0, at), systemPrompt.slice(at + 2)];
}
