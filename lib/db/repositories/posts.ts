import {
  and,
  asc,
  between,
  desc,
  eq,
  getTableColumns,
  gt,
  inArray,
  isNull,
  lt,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { Platform } from "@/lib/engine/schemas/enums";
import { NotFoundError, ValidationError } from "@/lib/utils/errors";
import { newId } from "@/lib/utils/ids";

import type { Database } from "../client";
import { exposures, postKind, posts, reactions, runs } from "../schema";
import { getAgentsByIds, type AgentRecord } from "./agents";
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
  "baseLikeCount",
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

/** The world's seed post templates (run_id null), in seq order (DATA_MODEL.md section 4.13). */
export async function listSeedTemplates(db: Database, worldId: string): Promise<PostRecord[]> {
  return db
    .select()
    .from(posts)
    .where(and(eq(posts.worldId, worldId), isNull(posts.runId)))
    .orderBy(asc(posts.seq));
}

const template = alias(posts, "template");

/** A run copy of `template`, keyed in table order (the insert-select maps columns by position). */
function seedCopyColumns(runId: string) {
  return {
    ...getTableColumns(template),
    id: sql<string>`copy.id`.as("id"),
    runId: sql<string>`${runId}::uuid`.as("run_id"),
    round: sql<number>`0::smallint`.as("round"),
    kind: sql<"seed">`'seed'::${sql.identifier(postKind.enumName)}`.as("kind"),
    runEventId: sql<null>`null::uuid`.as("run_event_id"),
    parentPostId: sql<null>`null::uuid`.as("parent_post_id"),
    rootPostId: sql<null>`null::uuid`.as("root_post_id"),
    quotedPostId: sql<null>`null::uuid`.as("quoted_post_id"),
    originPostId: template.id,
    // One source of truth: a copy's synthetic likes are the template's like_count (ENGINE.md section 5.4).
    baseLikeCount: sql<number>`${template.likeCount}::smallint`.as("base_like_count"),
    createdAt: sql<Date>`now()`.as("created_at"),
  };
}

/**
 * Copies the run's seed templates into the run (DATA_MODEL.md section 4.13) in one INSERT ... SELECT:
 * same seq, round 0, kind seed, counters copied, `base_like_count` = the template's `like_count`,
 * `origin_post_id` = the template. Existing copies are kept (ON CONFLICT on `posts_origin_uq`
 * (run_id, origin_post_id) DO NOTHING), so a resumed `init` inserts nothing
 * and keeps their recounted counters. Returns the number of copies inserted.
 */
export async function materializeSeedPosts(db: Database, runId: string): Promise<number> {
  const [run] = await db.select({ worldId: runs.worldId }).from(runs).where(eq(runs.id, runId));
  if (!run) throw new NotFoundError("Run");
  const templates = await db
    .select({ id: posts.id })
    .from(posts)
    .where(and(eq(posts.worldId, run.worldId), isNull(posts.runId)));
  if (templates.length === 0) return 0;
  // One UUID v7 per template from the app (DATA_MODEL.md section 1), paired in a JSON parameter.
  const copies = JSON.stringify(templates.map((t) => ({ template_id: t.id, id: newId() })));
  const source = db
    .select(seedCopyColumns(runId))
    .from(sql`jsonb_to_recordset(${copies}::jsonb) as copy(template_id uuid, id uuid)`)
    .innerJoin(template, sql`${template.id} = copy.template_id`);
  const inserted = await db
    .insert(posts)
    .select(source)
    .onConflictDoNothing({
      target: [posts.runId, posts.originPostId],
      where: sql`${posts.originPostId} is not null`,
    })
    .returning({ id: posts.id });
  return inserted.length;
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
 * (ENGINE.md section 12.3): likes = base_like_count + reactions, E = likes + 2 replies + 3 reposts +
 * 3 quotes. Everything is scoped to `runId`: rows of other runs and world-level seed posts (run_id
 * null) are neither counted nor written.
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
        like_count = p.base_like_count + coalesce(l.n, 0),
        reply_count = coalesce(rp.n, 0),
        repost_count = coalesce(q.reposts, 0),
        quote_count = coalesce(q.quotes, 0),
        exposure_count = coalesce(s.n, 0),
        engagement = p.base_like_count + coalesce(l.n, 0) + 2 * coalesce(rp.n, 0) + 3 * coalesce(q.reposts, 0) + 3 * coalesce(q.quotes, 0)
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
 * for the run's own posts only. The pairs travel as one JSON parameter, so a malformed id fails its
 * uuid cast instead of splitting into extra elements; JSON has no NaN, so non-finite scores are
 * refused first.
 */
export async function setHotScores(
  db: Database,
  runId: string,
  scores: readonly { readonly id: string; readonly hotScore: number }[],
): Promise<void> {
  if (scores.length === 0) return;
  if (!scores.every((score) => Number.isFinite(score.hotScore))) {
    throw new ValidationError("Hot scores must be finite numbers.", { reason: "invalid_score" });
  }
  const pairs = JSON.stringify(
    scores.map((score) => ({ id: score.id, hot_score: score.hotScore })),
  );
  await db.execute(sql`
    update posts p set hot_score = s.hot_score
    from jsonb_to_recordset(${pairs}::jsonb) as s(id uuid, hot_score float8)
    where p.id = s.id and p.run_id = ${runId}`);
}

export interface PostAuthorRef {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
  readonly segmentId: string | null;
  readonly actorRole: AgentRecord["actorRole"];
  readonly influenceTier: AgentRecord["influenceTier"];
}
/** A post with its author and the post it quotes or reposts (API R21). */
export type PostView = PostRecord & {
  readonly author: PostAuthorRef | null;
  readonly quoted: {
    readonly id: string;
    readonly seq: number;
    readonly content: string;
    readonly handle: string | null;
  } | null;
};

const uniqueIds = (ids: readonly (string | null)[]): string[] => [
  ...new Set(ids.filter((id): id is string => id !== null)),
];

/** Adds authors and quoted posts to `rows` in two lookups (no N+1); order is kept. */
export async function attachPostViews(
  db: Database,
  rows: readonly PostRecord[],
): Promise<PostView[]> {
  const quotedPosts = await getPostsByIds(db, uniqueIds(rows.map((row) => row.quotedPostId)));
  const quotedById = new Map(quotedPosts.map((post) => [post.id, post]));
  const authorIds = uniqueIds([
    ...rows.map((row) => row.authorAgentId),
    ...quotedPosts.map((post) => post.authorAgentId),
  ]);
  const authors = new Map((await getAgentsByIds(db, authorIds)).map((agent) => [agent.id, agent]));
  return rows.map((row) => {
    const author = row.authorAgentId ? authors.get(row.authorAgentId) : undefined;
    const quote = row.quotedPostId ? quotedById.get(row.quotedPostId) : undefined;
    const quoteAuthor = quote?.authorAgentId ? authors.get(quote.authorAgentId) : undefined;
    return {
      ...row,
      author: author
        ? {
            id: author.id,
            name: author.name,
            handle: author.handle,
            segmentId: author.segmentId,
            actorRole: author.actorRole,
            influenceTier: author.influenceTier,
          }
        : null,
      quoted: quote
        ? {
            id: quote.id,
            seq: quote.seq,
            content: quote.content,
            handle: quoteAuthor?.handle ?? null,
          }
        : null,
    };
  });
}
