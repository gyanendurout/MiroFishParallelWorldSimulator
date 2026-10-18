import {
  and,
  asc,
  between,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import type { Platform } from "@/lib/engine/schemas/enums";

import type { Database } from "../client";
import { exposures, posts, reactions } from "../schema";
import { chunk, excludedSet } from "./helpers";

export type PostRecord = typeof posts.$inferSelect;
export type NewPostRecord = Omit<typeof posts.$inferInsert, "id" | "createdAt">;
export type ReactionRecord = typeof reactions.$inferSelect;
export type NewReactionRecord = Omit<typeof reactions.$inferInsert, "id" | "createdAt">;
export type ExposureRecord = typeof exposures.$inferSelect;
export type NewExposureRecord = Omit<typeof exposures.$inferInsert, "createdAt">;

const POST_CONTENT_COLUMNS = [
  "round",
  "simMinute",
  "platform",
  "kind",
  "communitySlug",
  "authorAgentId",
  "authorLabel",
  "authorSegmentId",
  "runEventId",
  "parentPostId",
  "rootPostId",
  "quotedPostId",
  "title",
  "content",
  "sentiment",
  "topics",
  "mentionsSubject",
  "brandMentions",
  "authorIntent",
] as const;

/** Upsert on (world_id, run_id, seq) (ENGINE.md section 12.1); counters are left to the recount. */
export async function upsertPosts(
  db: Database,
  rows: readonly NewPostRecord[],
): Promise<PostRecord[]> {
  const saved: PostRecord[][] = [];
  for (const part of chunk(rows, 300)) {
    saved.push(
      await db
        .insert(posts)
        .values(part)
        .onConflictDoUpdate({
          target: [posts.worldId, posts.runId, posts.seq],
          set: excludedSet(posts, POST_CONTENT_COLUMNS),
        })
        .returning(),
    );
  }
  return saved.flat();
}

export async function getPostsByIds(db: Database, ids: readonly string[]): Promise<PostRecord[]> {
  if (ids.length === 0) return [];
  return db
    .select()
    .from(posts)
    .where(inArray(posts.id, [...ids]))
    .orderBy(asc(posts.seq));
}

export interface PostQuery {
  readonly runId: string;
  readonly round?: number;
  readonly platform?: Platform;
  readonly segmentId?: string;
  readonly afterSeq?: number;
  readonly beforeSeq?: number;
  readonly limit: number;
}

/** The post browser and live feed (API R21): newest first, filtered, keyset by seq. */
export async function listPosts(db: Database, query: PostQuery): Promise<PostRecord[]> {
  const conditions = [
    eq(posts.runId, query.runId),
    query.round === undefined ? undefined : eq(posts.round, query.round),
    query.platform ? eq(posts.platform, query.platform) : undefined,
    query.segmentId ? eq(posts.authorSegmentId, query.segmentId) : undefined,
    query.afterSeq === undefined ? undefined : gt(posts.seq, query.afterSeq),
    query.beforeSeq === undefined ? undefined : lt(posts.seq, query.beforeSeq),
  ].filter((condition): condition is SQL => condition !== undefined);
  return db
    .select()
    .from(posts)
    .where(and(...conditions))
    .orderBy(desc(posts.seq))
    .limit(query.limit);
}

/** Feed and forum candidates (ENGINE.md section 8): run posts of a round window plus the seed posts. */
export async function listRunPostsInRounds(
  db: Database,
  window: {
    readonly worldId: string;
    readonly runId: string;
    readonly fromRound: number;
    readonly toRound: number;
  },
): Promise<PostRecord[]> {
  const runPosts = and(
    eq(posts.runId, window.runId),
    between(posts.round, window.fromRound, window.toRound),
  );
  const seedPosts = and(eq(posts.worldId, window.worldId), isNull(posts.runId));
  return db.select().from(posts).where(or(runPosts, seedPosts)).orderBy(asc(posts.seq));
}

/** A second like of the same post by the same agent is a no-op (reactions_uq). */
export async function upsertReactions(
  db: Database,
  rows: readonly NewReactionRecord[],
): Promise<number> {
  let inserted = 0;
  for (const part of chunk(rows)) {
    inserted += (
      await db.insert(reactions).values(part).onConflictDoNothing().returning({ id: reactions.id })
    ).length;
  }
  return inserted;
}

export async function upsertExposures(
  db: Database,
  rows: readonly NewExposureRecord[],
): Promise<number> {
  for (const part of chunk(rows, 300)) {
    await db
      .insert(exposures)
      .values(part)
      .onConflictDoUpdate({
        target: [exposures.runId, exposures.round, exposures.agentId],
        set: excludedSet(exposures, [
          "postIds",
          "threadIds",
          "seenReplyIds",
          "subjectExposed",
          "subjectItemCount",
          "newItemCount",
        ]),
      });
  }
  return rows.length;
}

/** The agent's latest exposures, newest round first (memory, ENGINE.md section 11). */
export async function listRecentExposures(
  db: Database,
  query: {
    readonly runId: string;
    readonly agentId: string;
    readonly beforeRound: number;
    readonly limit: number;
  },
): Promise<ExposureRecord[]> {
  return db
    .select()
    .from(exposures)
    .where(
      and(
        eq(exposures.runId, query.runId),
        eq(exposures.agentId, query.agentId),
        lt(exposures.round, query.beforeRound),
      ),
    )
    .orderBy(desc(exposures.round))
    .limit(query.limit);
}

/**
 * Engagement counters recomputed from rows, never incremented, so retries cannot double count
 * (ENGINE.md section 12.3): E = likes + 2 replies + 3 reposts + 3 quotes.
 */
export async function recountPostCounters(
  db: Database,
  runId: string,
  postIds: readonly string[],
): Promise<void> {
  if (postIds.length === 0) return;
  const likes = sql`(select count(*) from ${reactions} r where r.post_id = ${posts.id} and r.run_id = ${runId})::int`;
  const replies = sql`(select count(*) from ${posts} c where c.parent_post_id = ${posts.id})::int`;
  const reposts = sql`(select count(*) from ${posts} c where c.quoted_post_id = ${posts.id} and c.kind = 'repost')::int`;
  const quotes = sql`(select count(*) from ${posts} c where c.quoted_post_id = ${posts.id} and c.kind = 'quote')::int`;
  const seen = sql`(select count(*) from ${exposures} e where e.run_id = ${runId} and (${posts.id} = any(e.post_ids) or ${posts.id} = any(e.thread_ids) or ${posts.id} = any(e.seen_reply_ids)))::int`;
  for (const part of chunk(postIds)) {
    await db
      .update(posts)
      .set({
        likeCount: likes,
        replyCount: replies,
        repostCount: reposts,
        quoteCount: quotes,
        exposureCount: seen,
      })
      .where(inArray(posts.id, part));
    await db
      .update(posts)
      .set({
        engagement: sql`${posts.likeCount} + 2 * ${posts.replyCount} + 3 * ${posts.repostCount} + 3 * ${posts.quoteCount}`,
      })
      .where(inArray(posts.id, part));
  }
}

/** Forum hot scores are computed by the engine (ENGINE.md section 8.3) and stored here. */
export async function setHotScores(
  db: Database,
  scores: readonly { readonly id: string; readonly hotScore: number }[],
): Promise<void> {
  for (const score of scores) {
    await db.update(posts).set({ hotScore: score.hotScore }).where(eq(posts.id, score.id));
  }
}
