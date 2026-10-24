// lib/engine/rounds/brands.ts
import { mentionsAny, slugify } from "../text";

/** posts.brand_mentions: "subject" when the post mentions the subject, plus every competitor key named in content or topics (ENGINE §12.2). */
export function brandMentionsOf(input: {
  readonly content: string;
  readonly topics: readonly string[];
  readonly mentionsSubject: boolean;
  readonly competitors: readonly string[];
}): string[] {
  const competitorKeys = input.competitors
    .filter((name) => mentionsAny(input.content, [name]) || input.topics.includes(slugify(name)))
    .map((name) => slugify(name));
  return [...(input.mentionsSubject ? ["subject"] : []), ...competitorKeys];
}
