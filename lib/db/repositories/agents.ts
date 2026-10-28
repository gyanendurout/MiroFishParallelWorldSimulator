import { and, asc, eq, gt, ilike, inArray, isNotNull, isNull, or, type SQL } from "drizzle-orm";

import {
  AgentAttributesSchema,
  AgentBaselineSchema,
  PersonaProfileSchema,
} from "@/lib/engine/schemas/agent";
import { ACTIVITY_TIERS, type ActivityTier, type InfluenceTier } from "@/lib/engine/schemas/enums";

import type { Database } from "../client";
import { agentFollows, agents, communities } from "../schema";
import { chunk, excludedSet, parseForWrite } from "./helpers";

export type AgentRecord = typeof agents.$inferSelect;
export type NewAgentRecord = Omit<typeof agents.$inferInsert, "createdAt">;
export type FollowRecord = typeof agentFollows.$inferSelect;
export type NewFollowRecord = Omit<typeof agentFollows.$inferInsert, "id" | "createdAt">;
export type CommunityRecord = typeof communities.$inferSelect;
export type NewCommunityRecord = Omit<typeof communities.$inferInsert, "id" | "createdAt">;

const checkedAgent = (agent: NewAgentRecord): NewAgentRecord => ({
  ...agent,
  attributes: parseForWrite(AgentAttributesSchema, agent.attributes),
  persona: parseForWrite(PersonaProfileSchema, agent.persona),
  baseline: parseForWrite(AgentBaselineSchema, agent.baseline),
});

/** Upsert on (world_id, index): a retried agents-batch step overwrites the same rows. */
export async function upsertAgents(
  db: Database,
  rows: readonly NewAgentRecord[],
): Promise<AgentRecord[]> {
  const saved: AgentRecord[][] = [];
  for (const part of chunk(rows.map(checkedAgent), 200)) {
    saved.push(
      await db
        .insert(agents)
        .values(part)
        .onConflictDoUpdate({
          target: [agents.worldId, agents.index],
          set: excludedSet(agents, [
            "segmentId",
            "actorRole",
            "name",
            "handle",
            "activityTier",
            "influenceTier",
            "attributes",
            "persona",
            "baseline",
            "systemPrompt",
            "systemPromptHash",
            "promptTokens",
            "seed",
            "model",
            "promptVersion",
          ]),
        })
        .returning(),
    );
  }
  return saved.flat();
}

export interface AgentQuery {
  readonly segmentId?: string;
  readonly activityTier?: ActivityTier;
  readonly afterIndex?: number;
  readonly limit?: number;
}

/** Index order (DATA_MODEL.md section 9 rule 4). */
export async function listAgents(
  db: Database,
  worldId: string,
  query: AgentQuery = {},
): Promise<AgentRecord[]> {
  const conditions = [
    eq(agents.worldId, worldId),
    query.segmentId ? eq(agents.segmentId, query.segmentId) : undefined,
    query.activityTier ? eq(agents.activityTier, query.activityTier) : undefined,
    query.afterIndex === undefined ? undefined : gt(agents.index, query.afterIndex),
  ].filter((condition): condition is SQL => condition !== undefined);
  const base = db
    .select()
    .from(agents)
    .where(and(...conditions))
    .orderBy(asc(agents.index));
  return query.limit === undefined ? base : base.limit(query.limit);
}

export async function getAgent(db: Database, id: string): Promise<AgentRecord | null> {
  const [row] = await db.select().from(agents).where(eq(agents.id, id));
  return row ?? null;
}

const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (char) => `\\${char}`);

export interface AgentPageFilter {
  /** Keyset: index of the last row of the previous page. */
  readonly afterIndex?: number;
  readonly limit: number;
  readonly segment?: string;
  /** Matches the activity tier or the influence tier. */
  readonly tier?: string;
  /** Case-insensitive substring of the name or the handle. */
  readonly q?: string;
}

function tierCondition(tier: string | undefined): SQL | undefined {
  if (tier === undefined) return undefined;
  return (ACTIVITY_TIERS as readonly string[]).includes(tier)
    ? eq(agents.activityTier, tier as ActivityTier)
    : eq(agents.influenceTier, tier as InfluenceTier);
}

/** R11 agents page: ordered by index (unique per world), `limit + 1` rows so the caller sees whether more exist. */
export async function pageAgents(
  db: Database,
  worldId: string,
  filter: AgentPageFilter,
): Promise<AgentRecord[]> {
  const like = filter.q ? `%${escapeLike(filter.q)}%` : undefined;
  return db
    .select()
    .from(agents)
    .where(
      and(
        eq(agents.worldId, worldId),
        filter.afterIndex === undefined ? undefined : gt(agents.index, filter.afterIndex),
        filter.segment ? eq(agents.segmentId, filter.segment) : undefined,
        tierCondition(filter.tier),
        like ? or(ilike(agents.name, like), ilike(agents.handle, like)) : undefined,
      ),
    )
    .orderBy(asc(agents.index))
    .limit(filter.limit + 1);
}

/** Named actors (actor_role set): the only valid event authors (API.md R14). */
export async function listActorAgents(db: Database, worldId: string): Promise<AgentRecord[]> {
  return db
    .select()
    .from(agents)
    .where(and(eq(agents.worldId, worldId), isNotNull(agents.actorRole)))
    .orderBy(asc(agents.index));
}

export async function getAgentsByIds(db: Database, ids: readonly string[]): Promise<AgentRecord[]> {
  if (ids.length === 0) return [];
  return db
    .select()
    .from(agents)
    .where(inArray(agents.id, [...ids]))
    .orderBy(asc(agents.index));
}

/** A repeated follow is a no-op (follows_uq, NULLS NOT DISTINCT). */
export async function insertFollows(
  db: Database,
  rows: readonly NewFollowRecord[],
): Promise<number> {
  let inserted = 0;
  for (const part of chunk(rows)) {
    const saved = await db
      .insert(agentFollows)
      .values(part)
      .onConflictDoNothing()
      .returning({ id: agentFollows.id });
    inserted += saved.length;
  }
  return inserted;
}

/** A run's effective graph: initial edges plus the follows made in that run. */
export async function listFollows(
  db: Database,
  worldId: string,
  runId: string | null = null,
): Promise<FollowRecord[]> {
  const scope =
    runId === null
      ? isNull(agentFollows.runId)
      : or(isNull(agentFollows.runId), eq(agentFollows.runId, runId));
  return db
    .select()
    .from(agentFollows)
    .where(and(eq(agentFollows.worldId, worldId), scope))
    .orderBy(asc(agentFollows.round), asc(agentFollows.id));
}

export async function upsertCommunities(
  db: Database,
  rows: readonly NewCommunityRecord[],
): Promise<CommunityRecord[]> {
  if (rows.length === 0) return [];
  return db
    .insert(communities)
    .values([...rows])
    .onConflictDoUpdate({
      target: [communities.worldId, communities.slug],
      set: excludedSet(communities, [
        "name",
        "description",
        "topicTags",
        "segmentAffinity",
        "memberCount",
      ]),
    })
    .returning();
}

export async function listCommunities(db: Database, worldId: string): Promise<CommunityRecord[]> {
  return db
    .select()
    .from(communities)
    .where(eq(communities.worldId, worldId))
    .orderBy(asc(communities.slug));
}
