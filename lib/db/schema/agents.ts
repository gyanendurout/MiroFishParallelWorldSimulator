import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import type { AgentAttributes, AgentBaseline, PersonaProfile } from "@/lib/engine/schemas/agent";

import { createdAt, id, textList } from "./columns";
import { activityTier, actorRole, followOrigin, influenceTier } from "./enums";
import { runs } from "./runs";
import { worlds } from "./worlds";

const worldRef = () =>
  uuid()
    .notNull()
    .references(() => worlds.id, { onDelete: "cascade" });

/** DATA_MODEL.md section 4.7: population agents (index 0..N-1) and named actors (N..). */
export const agents = pgTable(
  "agents",
  {
    id: id(),
    worldId: worldRef(),
    index: integer().notNull(),
    segmentId: text(),
    actorRole: actorRole(),
    name: text().notNull(),
    handle: text().notNull(),
    activityTier: activityTier().notNull(),
    influenceTier: influenceTier().notNull(),
    attributes: jsonb().$type<AgentAttributes>().notNull(),
    persona: jsonb().$type<PersonaProfile>().notNull(),
    baseline: jsonb().$type<AgentBaseline>().notNull(),
    systemPrompt: text().notNull(),
    systemPromptHash: text().notNull(),
    promptTokens: integer().notNull(),
    seed: integer().notNull(),
    model: text().notNull(),
    promptVersion: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("agents_world_index_uq").on(t.worldId, t.index),
    unique("agents_world_handle_uq").on(t.worldId, t.handle),
    index("agents_world_segment_idx").on(t.worldId, t.segmentId),
  ],
).enableRLS();

/** DATA_MODEL.md section 4.8: run_id null = initial world graph, else a follow made in that run. */
export const agentFollows = pgTable(
  "agent_follows",
  {
    id: id(),
    worldId: worldRef(),
    runId: uuid().references(() => runs.id, { onDelete: "cascade" }),
    followerId: uuid()
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    followeeId: uuid()
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    origin: followOrigin().notNull(),
    round: smallint().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    unique("follows_uq").on(t.runId, t.followerId, t.followeeId).nullsNotDistinct(),
    index("follows_follower_idx").on(t.worldId, t.followerId),
    index("follows_followee_idx").on(t.worldId, t.followeeId),
    index("follows_follower_agent_idx").on(t.followerId),
    index("follows_followee_agent_idx").on(t.followeeId),
    check("follows_no_self", sql`${t.followerId} <> ${t.followeeId}`),
    check("follows_origin_matches_run", sql`(${t.origin} = 'initial') = (${t.runId} is null)`),
  ],
).enableRLS();

/** DATA_MODEL.md section 4.9: Forum spaces; membership lives in agents.attributes.communities. */
export const communities = pgTable(
  "communities",
  {
    id: id(),
    worldId: worldRef(),
    slug: text().notNull(),
    name: text().notNull(),
    description: text().notNull(),
    topicTags: textList(),
    segmentAffinity: jsonb()
      .$type<Record<string, number>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    memberCount: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [unique("communities_world_slug_uq").on(t.worldId, t.slug)],
).enableRLS();
