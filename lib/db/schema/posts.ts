import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { agents } from "./agents";
import { createdAt, id, textList, uuidList } from "./columns";
import { platform, postKind, reactionKind } from "./enums";
import { runEvents, runs } from "./runs";
import { worlds } from "./worlds";

const postRef = () => uuid().references((): AnyPgColumn => posts.id, { onDelete: "cascade" });

/**
 * DATA_MODEL.md section 4.13: world-level seed templates (run_id null) and run posts. Each run reads
 * its own copies of the seed posts (round 0, `origin_post_id` = template), so runs never share a row.
 */
export const posts = pgTable(
  "posts",
  {
    id: id(),
    worldId: uuid()
      .notNull()
      .references(() => worlds.id, { onDelete: "cascade" }),
    runId: uuid().references(() => runs.id, { onDelete: "cascade" }),
    round: smallint().notNull(),
    seq: integer().notNull(),
    simMinute: integer().notNull(),
    platform: platform().notNull(),
    kind: postKind().notNull(),
    communitySlug: text(),
    authorAgentId: uuid().references(() => agents.id, { onDelete: "cascade" }),
    authorLabel: text(),
    authorSegmentId: text(),
    runEventId: uuid().references(() => runEvents.id, { onDelete: "cascade" }),
    parentPostId: postRef(),
    rootPostId: postRef(),
    quotedPostId: postRef(),
    /** Run copies of seed posts: the world-level template they were materialised from. */
    originPostId: uuid().references((): AnyPgColumn => posts.id, { onDelete: "set null" }),
    /** Forum thread roots only, at most 120 chars (cross-lane addendum G12). */
    title: text(),
    content: text().notNull(),
    sentiment: doublePrecision().notNull(),
    topics: textList(),
    mentionsSubject: boolean().notNull(),
    brandMentions: textList(),
    authorIntent: doublePrecision(),
    likeCount: integer().notNull().default(0),
    /** A seed post's synthetic initial likes (ENGINE.md section 5.4); the recount adds reactions. */
    baseLikeCount: smallint().notNull().default(0),
    replyCount: integer().notNull().default(0),
    repostCount: integer().notNull().default(0),
    quoteCount: integer().notNull().default(0),
    exposureCount: integer().notNull().default(0),
    engagement: doublePrecision().notNull().default(0),
    hotScore: doublePrecision(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("posts_seq_uq").on(t.worldId, t.runId, t.seq).nullsNotDistinct(),
    index("posts_run_round_platform_idx").on(t.runId, t.round, t.platform),
    index("posts_run_seq_idx").on(t.runId, t.seq.desc().nullsFirst()),
    index("posts_run_segment_idx").on(t.runId, t.authorSegmentId, t.round),
    index("posts_root_idx").on(t.rootPostId),
    index("posts_parent_idx").on(t.parentPostId),
    index("posts_author_idx").on(t.authorAgentId),
    index("posts_quoted_idx").on(t.quotedPostId),
    index("posts_origin_idx")
      .on(t.originPostId)
      .where(sql`${t.originPostId} is not null`),
    /** A template is copied at most once per run: the conflict arbiter of posts.materializeSeeds. */
    uniqueIndex("posts_origin_uq")
      .on(t.runId, t.originPostId)
      .where(sql`${t.originPostId} is not null`),
    uniqueIndex("posts_event_uq")
      .on(t.runId, t.runEventId)
      .where(sql`${t.runEventId} is not null`),
    index("posts_run_event_idx")
      .on(t.runEventId)
      .where(sql`${t.runEventId} is not null`),
    index("posts_seed_idx")
      .on(t.worldId)
      .where(sql`${t.runId} is null`),
    check(
      "posts_title_ck",
      sql`${t.title} is null or (${t.platform} = 'forum' and ${t.parentPostId} is null and char_length(${t.title}) <= 120)`,
    ),
    check(
      "posts_origin_ck",
      sql`${t.originPostId} is null or (${t.runId} is not null and ${t.kind} = 'seed')`,
    ),
  ],
).enableRLS();

/** DATA_MODEL.md section 4.14: likes (Feed) and upvotes (Forum); a second like is a no-op. */
export const reactions = pgTable(
  "reactions",
  {
    id: id(),
    runId: uuid()
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    round: smallint().notNull(),
    postId: uuid()
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    agentId: uuid()
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    kind: reactionKind().notNull().default("like"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("reactions_uq").on(t.runId, t.postId, t.agentId, t.kind),
    index("reactions_run_round_idx").on(t.runId, t.round),
    index("reactions_post_idx").on(t.postId),
    index("reactions_agent_idx").on(t.agentId),
  ],
).enableRLS();

/** DATA_MODEL.md section 4.15: what each agent saw in each round (compact id arrays). */
export const exposures = pgTable(
  "exposures",
  {
    runId: uuid()
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    round: smallint().notNull(),
    agentId: uuid()
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    postIds: uuidList(),
    threadIds: uuidList(),
    seenReplyIds: uuidList(),
    subjectExposed: boolean().notNull(),
    subjectItemCount: smallint().notNull().default(0),
    newItemCount: smallint().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "exposures_pk", columns: [t.runId, t.round, t.agentId] }),
    index("exposures_agent_fk_idx").on(t.agentId),
    index("exposures_agent_idx").on(t.runId, t.agentId, t.round.desc().nullsFirst()),
  ],
).enableRLS();
