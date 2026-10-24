// lib/engine/social-graph/seed-posts.ts
import type { Community, SeedPostBatch } from "@/lib/engine/schemas";

import type { SampledAgent } from "../agents/sample";
import { INFLUENCE_WEIGHT, SAMPLING, SEED_POSTS, TIER_BASE } from "../constants";
import { clamp } from "../math";
import { createRng, streamKey, type Rng } from "../random";

export type SeedPostSlot = {
  readonly seq: number;
  readonly authorIndex: number;
  readonly platform: "feed" | "forum";
  readonly communitySlug: string | null;
  readonly simMinute: number;
  readonly topic: string;
  readonly likes: number;
};
export type SeedPostText = {
  readonly content: string;
  readonly topics: readonly string[];
  readonly sentiment: number;
};
type Author = Pick<SampledAgent, "index" | "activityTier" | "influenceTier" | "attributes">;
type Draft = Omit<SeedPostSlot, "seq" | "simMinute" | "likes">;

/** The day before Day 1: minutes −1,440 … −61 (ENGINE §5.4). */
const DAY_MINUTES = 1440;
const LAST_SEED_OFFSET = 1379;
const FALLBACK_TOPIC = "general";
/** The deterministic line's tone for a ref the model skipped. */
const FALLBACK_SENTIMENT = 0.1;
/** Handles are "@" + at most 20 characters (HandleSchema). */
const HANDLE_MAX_CHARS = 20;

export function seedPostCount(n: number): number {
  return clamp(Math.round(SEED_POSTS.share * n), SEED_POSTS.min, SEED_POSTS.max);
}

const usesFeed = (a: Author): boolean =>
  a.attributes.platforms.feed >= SAMPLING.platformUseThreshold;
const usesForum = (a: Author): boolean =>
  a.attributes.platforms.forum >= SAMPLING.platformUseThreshold &&
  a.attributes.communities.length > 0;
const nonEmpty = <T>(xs: readonly T[], fallback: readonly T[]): readonly T[] =>
  xs.length > 0 ? xs : fallback;
const pickAuthor = (rng: Rng, pool: readonly Author[]): Author =>
  pool[rng.weighted(pool.map((a) => TIER_BASE[a.activityTier]))] as Author;
const pickTopic = (rng: Rng, tags: readonly string[]): string =>
  tags.length > 0 ? rng.pick(tags) : FALLBACK_TOPIC;

function randomSlot(rng: Rng, pool: readonly Author[]): Draft {
  const author = pickAuthor(rng, pool);
  const { feed, forum } = author.attributes.platforms;
  const u = rng.next();
  const platform =
    usesFeed(author) && usesForum(author)
      ? u < feed / (feed + forum)
        ? "feed"
        : "forum"
      : usesForum(author)
        ? "forum"
        : "feed";
  const communitySlug = platform === "forum" ? rng.pick(author.attributes.communities) : null;
  return {
    authorIndex: author.index,
    platform,
    communitySlug,
    topic: pickTopic(rng, author.attributes.interestTags),
  };
}

/** Slot 0 = Feed, then one Forum slot per community (D18). */
function requiredSlots(
  rng: Rng,
  pool: readonly Author[],
  communities: readonly Community[],
): Draft[] {
  const feedAuthor = pickAuthor(rng, nonEmpty(pool.filter(usesFeed), pool));
  return [
    {
      authorIndex: feedAuthor.index,
      platform: "feed",
      communitySlug: null,
      topic: pickTopic(rng, feedAuthor.attributes.interestTags),
    },
    ...communities.map((c): Draft => {
      const members = pool.filter((a) => a.attributes.communities.includes(c.slug));
      const author = pickAuthor(rng, nonEmpty(members, pool));
      return {
        authorIndex: author.index,
        platform: "forum",
        communitySlug: c.slug,
        topic: pickTopic(rng, c.topicTags),
      };
    }),
  ];
}

/** D18: the rest random; authors weighted by tier base (non-lurkers); seq 1..K in time order (stream seed-posts). */
export function planSeedPosts(input: {
  readonly worldSeed: number;
  readonly population: readonly Author[];
  readonly communities: readonly Community[];
}): SeedPostSlot[] {
  const rng = createRng(streamKey(input.worldSeed, "seed-posts"));
  const ordered = input.population.toSorted((a, b) => a.index - b.index);
  const pool = nonEmpty(
    ordered.filter((a) => a.activityTier !== "lurker"),
    ordered,
  );
  const k = seedPostCount(input.population.length);
  const required = requiredSlots(rng, pool, input.communities);
  const rest = Array.from({ length: Math.max(0, k - required.length) }, () =>
    randomSlot(rng, pool),
  );
  const timed = [...required, ...rest].slice(0, k).map((s, slot) => ({
    ...s,
    slot,
    simMinute: -DAY_MINUTES + rng.int(0, LAST_SEED_OFFSET),
  }));
  const byIndex = new Map(ordered.map((a) => [a.index, a]));
  return timed
    .toSorted((a, b) => a.simMinute - b.simMinute || a.slot - b.slot)
    .map((s, i) => ({
      seq: i + 1,
      authorIndex: s.authorIndex,
      platform: s.platform,
      communitySlug: s.communitySlug,
      simMinute: s.simMinute,
      topic: s.topic,
      likes: Math.round(
        rng.next() *
          SEED_POSTS.likesScale *
          INFLUENCE_WEIGHT[byIndex.get(s.authorIndex)?.influenceTier ?? "nano"],
      ),
    }));
}

/** One text per slot (ref = position + 1): normalizeSeedPostBatch drops skipped refs, the engine fills them deterministically. */
export function completeSeedPosts(
  batch: SeedPostBatch,
  slots: readonly SeedPostSlot[],
): SeedPostText[] {
  const byRef = new Map(batch.posts.map((p) => [p.ref, p]));
  return slots.map((s, i) => {
    const p = byRef.get(i + 1);
    if (p)
      return {
        content: p.content,
        topics: p.topics.length > 0 ? p.topics : [s.topic],
        sentiment: p.sentiment,
      };
    return {
      content: `Anyone else thinking about ${s.topic.replace(/-/g, " ")} today?`,
      topics: [s.topic],
      sentiment: FALLBACK_SENTIMENT,
    };
  });
}

/** D8: "@desired~index" → final handles in index order; later duplicates get _2, _3 … (≤ 20 chars after "@"). */
export function resolveHandles(
  rows: readonly { readonly index: number; readonly handle: string }[],
): Map<number, string> {
  const taken = new Set<string>();
  const out = new Map<number, string>();
  for (const row of rows.toSorted((a, b) => a.index - b.index)) {
    const desired = row.handle.split("~")[0] ?? row.handle;
    let candidate = desired;
    for (let n = 2; taken.has(candidate); n++) {
      const suffix = `_${n}`;
      candidate = `${desired.slice(0, 1 + HANDLE_MAX_CHARS - suffix.length)}${suffix}`;
    }
    taken.add(candidate);
    out.set(row.index, candidate);
  }
  return out;
}
