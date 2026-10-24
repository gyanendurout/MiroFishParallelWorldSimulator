// lib/ai/prompts/seed-posts.ts
import type { SeedPostsMock } from "@/lib/ai/mock";

import { block, lines, UNTRUSTED_RULE, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "seed-posts@1";

export type SeedPostPromptSlot = {
  readonly ref: number;
  readonly author: string;
  readonly segment: string;
  readonly tone: string;
  readonly platform: "feed" | "forum";
  readonly community: string | null;
  readonly topic: string;
};

const slotLine = (s: SeedPostPromptSlot): string =>
  `- ref ${s.ref}: ${s.author} (${s.segment}, ${s.tone}) on the ${s.platform}${s.community ? ` in ${s.community}` : ""} about ${s.topic}`;

/** seed_posts (ENGINE §5.4): warm-up posts of the day before Day 1, one per ref. */
export function buildSeedPostsPrompt(input: {
  readonly worldBrief: string;
  readonly subject: string;
  readonly subjectIsPublic: boolean;
  readonly slots: readonly SeedPostPromptSlot[];
}): BuiltPrompt<SeedPostsMock> {
  const system = lines(
    "You write warm-up posts for a simulated community on the day before a scenario starts. Each post sounds like its author.",
    "Rules: Feed posts at most 280 characters, Forum posts at most 800; everyday topics of the community; no hashtag spam.",
    input.subjectIsPublic
      ? `You may mention ${input.subject} only if it fits naturally.`
      : `Do not mention ${input.subject}: it is not public yet.`,
    "sentiment is the post's tone from -1 to 1; topics are 1 to 3 short tags.",
    UNTRUSTED_RULE,
    "Output: JSON { posts: [{ ref, content, topics, sentiment }] } with one post per ref.",
  );
  const prompt = lines(
    `World brief: ${input.worldBrief}`,
    "",
    "Posts to write:",
    ...input.slots.map(slotLine),
  );
  const mock: SeedPostsMock = {
    subjectName: input.subject,
    subjectIsPublic: input.subjectIsPublic,
    posts: input.slots.map((s) => ({ ref: s.ref, platform: s.platform, topics: [s.topic] })),
  };
  return { instructions: [block(system)], prompt, mock };
}
