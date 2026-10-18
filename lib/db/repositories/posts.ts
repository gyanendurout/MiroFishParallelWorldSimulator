import { and, asc, between, desc, eq, gt, inArray, lt, or, sql, type SQL } from "drizzle-orm";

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
  "originPostId",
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

export type PostOrder = "asc" | "desc";
export interface PostQuery {
  readonly runId: string;
  readonly round?: number;
  readonly platform?: Platform;
  readonly segmentId?: string;
  /** Forum community slug. */
  readonly community?: string;
  /** Thread mode: the root post and every reply under it (`order: "asc"` reads it top-down). */
  readonly threadId?: string;
  /** seq order, newest first by default (API.md R21). */
  readonly order?: PostOrder;
  /** Keyset cursor: rows strictly past this seq in `order` direction (seq is unique per run). */
  readonly cursorSeq?: number;
  readonly limit: number;
}

const seqCursor = (order: PostOrder, cursorSeq: number | undefined): SQL | undefined => {
  if (cursorSeq === undefined) return undefined;
  return order === "asc" ? gt(posts.seq, cursorSeq) : lt(posts.seq, cursorSeq);
};

/** The post browser (API R21): filters AND-ed, seq order, keyset by seq. */
export async function listPosts(db: Database, query: PostQuery): Promise<PostRecord[]> {
  const order = query.order ?? "desc";
  const thread = query.threadId
    ? or(eq(posts.id, query.threadId), eq(posts.rootPostId, query.threadId))
    : undefined;
  const conditions = [
    eq(posts.runId, query.runId),
    query.round === undefined ? undefined : eq(posts.round, query.round),
    query.platform ? eq(posts.platform, query.platform) : undefined,
    query.segmentId ? eq(posts.authorSegmentId, query.segmentId) : undefined,
    query.community ? eq(posts.communitySlug, query.community) : undefined,
    thread,
    seqCursor(order, query.cursorSeq),
  ].filter((condition): condition is SQL => condition !== undefined);
  return db
    .select()
    .from(posts)
    .where(and(...conditions))
    .orderBy(order === "asc" ? asc(posts.seq) : desc(posts.seq))
    .limit(query.limit);
}

/**
 * Feed and forum candidates (ENGINE.md section 8): the run's own posts of a round window. Seed posts
 * are materialised per run at `init` (round 0 copies, DATA_MODEL.md section 4.13), so the world-level
 * templates (run_id null) are never candidates.
 */
export async function listRunPostsInRounds(
  db: Database,
  window: {
    readonly worldId: string;
    readonly runId: string;
    readonly fromRound: number;
    readonly toRound: number;
  },
): Promise<PostRecord[]> {
  return db
    .select()
    .from(posts)
    .where(
      and(
        eq(posts.worldId, window.worldId),
        eq(posts.runId, window.runId),
        between(posts.round, window.fromRound, window.toRound),
      ),
    )
    .orderBy(asc(posts.seq));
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
 * (ENGINE.md section 12.3): E = likes + 2 replies + 3 reposts + 3 quotes. Everything is scoped to
 * `runId`: rows of other runs and world-level seed posts (run_id null) are neither counted nor written.
 */
export async function recountPostCounters(
  db: Database,
  runId: string,
  postIds: readonly string[],
): Promise<void> {
  for (const part of chunk(postIds)) {
    const ids = sql.join(
      part.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    await db.execute(sql`
      with target as (select id from posts where run_id = ${runId} and id in (${ids})),
      likes as (
        select r.post_id as id, count(*)::int as n from reactions r
        where r.run_id = ${runId} and r.post_id in (select id from target) group by r.post_id),
      replies as (
        select c.parent_post_id as id, count(*)::int as n from posts c
        where c.run_id = ${runId} and c.parent_post_id in (select id from target) group by c.parent_post_id),
      quoted as (
        select c.quoted_post_id as id,
          count(*) filter (where c.kind = 'repost')::int as reposts,
          count(*) filter (where c.kind = 'quote')::int as quotes
        from posts c where c.run_id = ${runId} and c.quoted_post_id in (select id from target) group by c.quoted_post_id),
      seen as (
        select x.id, count(distinct (e.round, e.agent_id))::int as n
        from exposures e
        cross join lateral unnest(e.post_ids || e.thread_ids || e.seen_reply_ids) as x(id)
        where e.run_id = ${runId} and x.id in (select id from target) group by x.id)
      update posts p set
        like_count = coalesce(l.n, 0),
        reply_count = coalesce(rp.n, 0),
        repost_count = coalesce(q.reposts, 0),
        quote_count = coalesce(q.quotes, 0),
        exposure_count = coalesce(s.n, 0),
        engagement = coalesce(l.n, 0) + 2 * coalesce(rp.n, 0) + 3 * coalesce(q.reposts, 0) + 3 * coalesce(q.quotes, 0)
      from target t
      left join likes l on l.id = t.id
      left join replies rp on rp.id = t.id
      left join quoted q on q.id = t.id
      left join seen s on s.id = t.id
      where p.id = t.id and p.run_id = ${runId}`);
  }
}

/**
 * Forum hot scores are computed by the engine (ENGINE.md section 8.3) and stored in one statement,
 * for the run's own posts only. Ids and scores travel as two array literals (one parameter each).
 */
export async function setHotScores(
  db: Database,
  runId: string,
  scores: readonly { readonly id: string; readonly hotScore: number }[],
): Promise<void> {
  if (scores.length === 0) return;
  const ids = `{${scores.map((score) => score.id).join(",")}}`;
  const values = `{${scores.map((score) => String(score.hotScore)).join(",")}}`;
  await db.execute(sql`
    update posts p set hot_score = s.hot_score
    from unnest(${ids}::uuid[], ${values}::float8[]) as s(id, hot_score)
    where p.id = s.id and p.run_id = ${runId}`);
}
