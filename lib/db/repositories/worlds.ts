import { and, desc, eq, isNull, sql } from "drizzle-orm";

import {
  ErrorInfoSchema,
  JobProgressSchema,
  type ErrorInfo,
  type JobProgress,
} from "@/lib/engine/schemas/common";
import type { WorldSpecSource, WorldStatus } from "@/lib/engine/schemas/enums";
import { PopulationSpecSchema, type PopulationSpec } from "@/lib/engine/schemas/population";
import { WorldStatsSchema, type WorldStats } from "@/lib/engine/schemas/world";
import { NotFoundError } from "@/lib/utils/errors";

import type { Database } from "../client";
import { agents, communities, posts, worlds } from "../schema";
import { WORLD_TRANSITIONS, assertTransition } from "../transitions";
import { firstOrThrow, parseOptional } from "./helpers";
import { appendStatusChange } from "./job-events";

type Row = typeof worlds.$inferSelect;
export type WorldRecord = Omit<Row, "spec" | "stats" | "progress" | "error"> & {
  readonly spec: PopulationSpec | null;
  readonly stats: WorldStats | null;
  readonly progress: JobProgress | null;
  readonly error: ErrorInfo | null;
};
export interface NewWorldRecord {
  readonly scenarioId: string;
  readonly name: string;
  readonly seed: number;
  readonly targetSize: number;
  readonly specSource: WorldSpecSource;
  readonly spec?: PopulationSpec | null;
  readonly version?: number;
  readonly parentWorldId?: string | null;
  readonly requestId?: string | null;
}
/** Raw update: no state-machine check and no status event (use transitionWorld for those). */
export interface WorldPatch {
  readonly status?: WorldStatus;
  readonly error?: ErrorInfo | null;
  readonly specSource?: WorldSpecSource;
  readonly name?: string;
  readonly spec?: PopulationSpec | null;
  readonly stats?: WorldStats | null;
  readonly progress?: JobProgress | null;
  readonly modelIds?: Record<string, string>;
  readonly promptVersions?: Record<string, string>;
}

function toWorld(row: Row): WorldRecord {
  return {
    ...row,
    spec: parseOptional(PopulationSpecSchema, row.spec, "worlds.spec"),
    stats: parseOptional(WorldStatsSchema, row.stats, "worlds.stats"),
    progress: parseOptional(JobProgressSchema, row.progress, "worlds.progress"),
    error: parseOptional(ErrorInfoSchema, row.error, "worlds.error"),
  };
}

const checked = <T extends { spec?: PopulationSpec | null; stats?: WorldStats | null }>(
  value: T,
): T => ({
  ...value,
  ...(value.spec ? { spec: PopulationSpecSchema.parse(value.spec) } : {}),
  ...(value.stats ? { stats: WorldStatsSchema.parse(value.stats) } : {}),
});

export async function createWorld(db: Database, input: NewWorldRecord): Promise<WorldRecord> {
  const rows = await db.insert(worlds).values(checked(input)).returning();
  return toWorld(firstOrThrow(rows, "World"));
}

export async function getWorld(db: Database, id: string): Promise<WorldRecord | null> {
  const [row] = await db.select().from(worlds).where(eq(worlds.id, id));
  return row ? toWorld(row) : null;
}

export async function findWorldByRequestId(
  db: Database,
  requestId: string,
): Promise<WorldRecord | null> {
  const [row] = await db.select().from(worlds).where(eq(worlds.requestId, requestId));
  return row ? toWorld(row) : null;
}

export async function listWorlds(db: Database, scenarioId: string): Promise<WorldRecord[]> {
  const rows = await db
    .select()
    .from(worlds)
    .where(eq(worlds.scenarioId, scenarioId))
    .orderBy(desc(worlds.createdAt));
  return rows.map(toWorld);
}

export async function updateWorld(
  db: Database,
  id: string,
  patch: WorldPatch,
): Promise<WorldRecord> {
  const rows = await db.update(worlds).set(checked(patch)).where(eq(worlds.id, id)).returning();
  return toWorld(firstOrThrow(rows, "World"));
}

/** Adds this step's model spend to `worlds.cost_usd` (never recomputed from scratch). */
export async function addWorldCost(db: Database, id: string, usd: number): Promise<void> {
  await db
    .update(worlds)
    .set({ costUsd: sql`${worlds.costUsd} + ${usd}` })
    .where(eq(worlds.id, id));
}

export async function transitionWorld(
  db: Database,
  id: string,
  to: WorldStatus,
  patch: { readonly error?: ErrorInfo | null; readonly progress?: JobProgress | null } = {},
): Promise<WorldRecord> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: worlds.status, scenarioId: worlds.scenarioId })
      .from(worlds)
      .where(eq(worlds.id, id))
      .for("update");
    if (!current) throw new NotFoundError("World");
    assertTransition("world", WORLD_TRANSITIONS, current.status, to);
    const builtAt = to === "ready" ? { builtAt: new Date() } : {};
    const rows = await tx
      .update(worlds)
      .set({ ...patch, ...builtAt, status: to })
      .where(eq(worlds.id, id))
      .returning();
    if (current.status !== to) {
      await appendStatusChange(tx, {
        scenarioId: current.scenarioId,
        refType: "world",
        refId: id,
        from: current.status,
        to,
      });
    }
    return toWorld(firstOrThrow(rows, "World"));
  });
}

/** Rebuild (DATA_MODEL.md section 8.2): agents (and their follows), communities and seed posts go. */
export async function clearWorldPopulation(db: Database, worldId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(posts).where(and(eq(posts.worldId, worldId), isNull(posts.runId)));
    await tx.delete(communities).where(eq(communities.worldId, worldId));
    await tx.delete(agents).where(eq(agents.worldId, worldId));
  });
}
