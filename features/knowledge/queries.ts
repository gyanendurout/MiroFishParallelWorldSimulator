import "server-only";

import { API_LIMITS } from "@/lib/config/limits";
import {
  getRepositories,
  requireRow,
  type EntityRecord,
  type FactRecord,
  type RelationRecord,
  type WorldRecord,
} from "@/lib/db/repositories";
import type { KnowledgeStats } from "@/lib/engine/schemas";
import { InvalidStateError } from "@/lib/utils/errors";

import type { GraphQuery } from "./schemas";

export type GraphNodeDto = {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly salience: number;
  readonly mentions: number;
  readonly aliases: readonly string[];
  readonly description: string;
  /** Addendum G10: matches the newest world spec's subject name or aliases; false before a world. */
  readonly isSubject: boolean;
};
export type GraphLinkDto = {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly type: string;
  readonly weight: number;
};
export type GraphFactDto = {
  readonly id: string;
  readonly statement: string;
  readonly entityIds: readonly string[];
  readonly quote: string;
  readonly seedDocumentId: string | null;
  readonly confidence: number;
  readonly salience: number;
};
export type KnowledgeGraphDto = {
  readonly nodes: readonly GraphNodeDto[];
  readonly links: readonly GraphLinkDto[];
  readonly facts: readonly GraphFactDto[];
  readonly stats: KnowledgeStats | null;
  readonly stale: boolean;
  readonly truncated: boolean;
};

const fold = (name: string): string => name.trim().toLowerCase();

/** The subject's names from the newest world that has a spec (worlds are listed newest first). */
function subjectNames(worlds: readonly WorldRecord[]): ReadonlySet<string> {
  const subject = worlds.find((world) => world.spec !== null)?.spec?.subject;
  return new Set(subject ? [subject.name, ...subject.aliases].map(fold) : []);
}

function toNode(entity: EntityRecord, subject: ReadonlySet<string>): GraphNodeDto {
  const names = [entity.name, ...entity.aliases].map(fold);
  return {
    id: entity.id,
    name: entity.name,
    type: entity.type,
    salience: entity.salience,
    mentions: entity.mentions,
    aliases: entity.aliases,
    description: entity.description,
    isSubject: names.some((name) => subject.has(name)),
  };
}

const toLink = (relation: RelationRecord): GraphLinkDto => ({
  id: relation.id,
  source: relation.sourceEntityId,
  target: relation.targetEntityId,
  type: relation.type,
  weight: relation.weight,
});

const toFact = (fact: FactRecord): GraphFactDto => ({
  id: fact.id,
  statement: fact.statement,
  entityIds: fact.entityIds,
  quote: fact.quote,
  seedDocumentId: fact.seedDocumentId,
  confidence: fact.confidence,
  salience: fact.salience,
});

/** R9 — also the loader of the Knowledge tab (T4.3). Links only between returned nodes. */
export async function getKnowledgeGraph(
  scenarioId: string,
  query: GraphQuery,
): Promise<KnowledgeGraphDto> {
  const repos = await getRepositories();
  const scenario = await requireRow(repos.scenarios.findById(scenarioId), "Scenario");
  if (!scenario.knowledgeStats) {
    throw new InvalidStateError(
      "Build the knowledge graph first.",
      "not_extracted",
      scenario.status,
    );
  }
  const [entities, relations, facts, worlds] = await Promise.all([
    repos.knowledge.listEntities(scenarioId, { ...query, limit: query.limit + 1 }),
    repos.knowledge.listRelations(scenarioId),
    repos.knowledge.listFacts(scenarioId, API_LIMITS.GRAPH_FACT_LIMIT),
    repos.worlds.listByScenario(scenarioId),
  ]);
  const kept = entities.slice(0, query.limit);
  const ids = new Set(kept.map((entity) => entity.id));
  const subject = subjectNames(worlds);
  return {
    nodes: kept.map((entity) => toNode(entity, subject)),
    links: relations
      .filter((relation) => ids.has(relation.sourceEntityId) && ids.has(relation.targetEntityId))
      .map(toLink),
    facts: facts.map(toFact),
    stats: scenario.knowledgeStats,
    stale: scenario.knowledgeStale,
    truncated: entities.length > query.limit,
  };
}
