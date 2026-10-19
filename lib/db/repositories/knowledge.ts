import { and, asc, desc, eq, gte, inArray, type SQL } from "drizzle-orm";

import type { EntityType } from "@/lib/engine/schemas/enums";
import { SourceRefSchema } from "@/lib/engine/schemas/knowledge";

import type { Database } from "../client";
import { entities, facts, relations } from "../schema";
import { chunk, parseForWrite } from "./helpers";

export type EntityRecord = typeof entities.$inferSelect;
export type RelationRecord = typeof relations.$inferSelect;
export type FactRecord = typeof facts.$inferSelect;
/** Ids are assigned by the caller (newId()) so relations and facts can reference new entities. */
export type NewEntityRecord = Omit<typeof entities.$inferInsert, "scenarioId" | "createdAt"> & {
  readonly id: string;
};
export type NewRelationRecord = Omit<typeof relations.$inferInsert, "scenarioId" | "createdAt">;
export type NewFactRecord = Omit<typeof facts.$inferInsert, "scenarioId" | "createdAt">;
export interface KnowledgeGraph {
  readonly entities: readonly NewEntityRecord[];
  readonly relations: readonly NewRelationRecord[];
  readonly facts: readonly NewFactRecord[];
}

const sourceRefs = SourceRefSchema.array();

/** `merge-entities` of extract-knowledge: replaces the scenario's graph in one transaction (ENGINE.md 2.3 step 8). */
export async function replaceKnowledge(
  db: Database,
  scenarioId: string,
  graph: KnowledgeGraph,
): Promise<{ entities: number; relations: number; facts: number }> {
  const owned = <T extends object>(rows: readonly T[]) =>
    rows.map((row) => ({ ...row, scenarioId }));
  return db.transaction(async (tx) => {
    await tx.delete(facts).where(eq(facts.scenarioId, scenarioId));
    await tx.delete(entities).where(eq(entities.scenarioId, scenarioId));
    for (const part of chunk(
      owned(
        graph.entities.map((e) => ({
          ...e,
          sourceRefs: parseForWrite(sourceRefs, e.sourceRefs ?? []),
        })),
      ),
    )) {
      await tx.insert(entities).values(part);
    }
    for (const part of chunk(
      owned(
        graph.relations.map((r) => ({
          ...r,
          sourceRefs: parseForWrite(sourceRefs, r.sourceRefs ?? []),
        })),
      ),
    )) {
      await tx.insert(relations).values(part);
    }
    for (const part of chunk(owned(graph.facts))) await tx.insert(facts).values(part);
    return {
      entities: graph.entities.length,
      relations: graph.relations.length,
      facts: graph.facts.length,
    };
  });
}

export interface EntityQuery {
  readonly types?: readonly EntityType[];
  readonly minSalience?: number;
  readonly limit: number;
}

/** Highest salience first (entities_salience_idx), ties by name. */
export async function listEntities(
  db: Database,
  scenarioId: string,
  query: EntityQuery,
): Promise<EntityRecord[]> {
  const conditions = [
    eq(entities.scenarioId, scenarioId),
    query.types && query.types.length > 0 ? inArray(entities.type, [...query.types]) : undefined,
    query.minSalience === undefined ? undefined : gte(entities.salience, query.minSalience),
  ].filter((condition): condition is SQL => condition !== undefined);
  return db
    .select()
    .from(entities)
    .where(and(...conditions))
    .orderBy(desc(entities.salience), asc(entities.name))
    .limit(query.limit);
}

export async function listRelations(db: Database, scenarioId: string): Promise<RelationRecord[]> {
  return db
    .select()
    .from(relations)
    .where(eq(relations.scenarioId, scenarioId))
    .orderBy(desc(relations.weight), asc(relations.id));
}

export async function listFacts(
  db: Database,
  scenarioId: string,
  limit: number,
): Promise<FactRecord[]> {
  return db
    .select()
    .from(facts)
    .where(eq(facts.scenarioId, scenarioId))
    .orderBy(desc(facts.salience), asc(facts.id))
    .limit(limit);
}
