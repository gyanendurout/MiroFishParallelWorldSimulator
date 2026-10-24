// lib/engine/knowledge/merge.ts
import type { EntityType, SourceRef } from "@/lib/engine/schemas";

import { MERGE } from "../constants";
import { isTokenSubset, jaccardSets, matchForm, normalizeName, trigrams } from "./normalize";
import { entitySalience, factSalience } from "./salience";

export type EntityMention = {
  readonly name: string;
  readonly type: EntityType;
  readonly aliases: readonly string[];
  readonly description: string;
  readonly ref: SourceRef;
  readonly order: readonly [number, number, number];
};
export type RelationMention = {
  readonly source: string;
  readonly target: string;
  readonly type: string;
  readonly description: string;
  readonly ref: SourceRef;
};
export type FactMention = {
  readonly statement: string;
  readonly entities: readonly string[];
  readonly quote: string;
  readonly confidence: number;
  readonly ref: SourceRef;
};
export type Cluster = {
  readonly key: string;
  readonly type: EntityType;
  readonly normalizedName: string;
  readonly mentions: readonly EntityMention[];
};
export type MergePair = {
  readonly pair: number;
  readonly a: string;
  readonly b: string;
  readonly similarity: number;
};
export type MergePlan = {
  readonly clusters: readonly Cluster[];
  readonly autoMerges: readonly (readonly [string, string])[];
  readonly askPairs: readonly MergePair[];
};
export type MergedEntity = {
  readonly id: string;
  readonly name: string;
  readonly normalizedName: string;
  readonly type: EntityType;
  readonly aliases: readonly string[];
  readonly description: string;
  readonly mentions: number;
  readonly sourceRefs: readonly SourceRef[];
  readonly salience: number;
};
export type MergedRelation = {
  readonly sourceId: string;
  readonly targetId: string;
  readonly type: string;
  readonly description: string;
  readonly weight: number;
  readonly sourceRefs: readonly SourceRef[];
};
export type MergedFact = {
  readonly statement: string;
  readonly entityIds: readonly string[];
  readonly quote: string;
  readonly confidence: number;
  readonly salience: number;
  readonly ref: SourceRef;
};
export type GraphBuild = {
  readonly entities: readonly MergedEntity[];
  readonly relations: readonly MergedRelation[];
  readonly facts: readonly MergedFact[];
  readonly truncated: number;
  readonly mergedByRule: number;
  readonly mergedByModel: number;
};

/**
 * Edge characters without name content: whitespace and punctuation that normalizeName drops. "&"
 * (normalised to "and") and brackets (which pair up) stay, so normalizeName(trimForm(x)) equals
 * normalizeName(x) and a merged name keeps the normalised form of its group: two groups can never
 * share (type, normalizedName), the entities' unique key.
 */
const isEdgeNoise = (ch: string): boolean =>
  /^[\s\p{P}]$/u.test(ch) && !/^[\p{Ps}\p{Pe}]$/u.test(ch) && normalizeName(ch) === "";

function trimForm(name: string): string {
  const points = Array.from(name);
  let start = 0;
  let end = points.length;
  while (start < end && isEdgeNoise(points[start] ?? "")) start++;
  while (end > start && isEdgeNoise(points[end - 1] ?? "")) end--;
  return points.slice(start, end).join("");
}

/** Exact groups on (type, normalizedName); organisation items whose name also occurs as a brand become brand. */
export function exactClusters(mentions: readonly EntityMention[]): Cluster[] {
  const brandNames = new Set(
    mentions.filter((x) => x.type === "brand").map((x) => normalizeName(x.name)),
  );
  const groups = new Map<string, EntityMention[]>();
  for (const mention of mentions) {
    const normalized = normalizeName(mention.name);
    if (normalized === "") continue;
    const type: EntityType =
      mention.type === "organization" && brandNames.has(normalized) ? "brand" : mention.type;
    const key = `${type}|${normalized}`;
    groups.set(key, [...(groups.get(key) ?? []), { ...mention, type }]);
  }
  return [...groups.entries()]
    .map(([key, ms]) => ({
      key,
      type: (ms[0] as EntityMention).type,
      normalizedName: key.slice(key.indexOf("|") + 1),
      mentions: ms,
    }))
    .toSorted((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** Ordered digit runs of a normalised name: "gen 2 2025" → "2|2025". */
const digitSignature = (normalized: string): string => (normalized.match(/\d+/g) ?? []).join("|");

/** Numbered variants ("gen 2" vs "gen 3", "2025" vs "2026") are never auto-merged (ENGINE §2.3 step 3). */
const autoMergeable = (a: Cluster, b: Cluster, similarity: number): boolean =>
  similarity >= MERGE.autoThreshold &&
  digitSignature(a.normalizedName) === digitSignature(b.normalizedName);

const compareText = (x: string, y: string): number => (x < y ? -1 : x > y ? 1 : 0);

/** ≥ 0.90 auto-merge; 0.60–0.90 or token subset → analyst, ≤ 200 pairs, highest similarity first. */
export function planMerge(mentions: readonly EntityMention[]): MergePlan {
  const clusters = exactClusters(mentions);
  const grams = clusters.map((c) => trigrams(c.normalizedName));
  const autoMerges: (readonly [string, string])[] = [];
  const ask: Omit<MergePair, "pair">[] = [];
  clusters.forEach((a, i) => {
    for (let j = i + 1; j < clusters.length; j++) {
      const b = clusters[j] as Cluster;
      if (a.type !== b.type) continue;
      const similarity = jaccardSets(grams[i] as Set<string>, grams[j] as Set<string>);
      if (autoMergeable(a, b, similarity)) autoMerges.push([a.key, b.key]);
      else if (
        similarity >= MERGE.askThreshold ||
        isTokenSubset(a.normalizedName, b.normalizedName)
      )
        ask.push({ a: a.key, b: b.key, similarity });
    }
  });
  const askPairs = ask
    .toSorted(
      (x, y) => y.similarity - x.similarity || compareText(x.a, y.a) || compareText(x.b, y.b),
    )
    .slice(0, MERGE.maxPairs)
    .map((p, pair) => ({ ...p, pair }));
  return { clusters, autoMerges, askPairs };
}

/** Union-find; each set's root is its lexicographically smallest key. */
export function unionFind(
  keys: readonly string[],
  merges: readonly (readonly [string, string])[],
): Map<string, string> {
  const parent = new Map(keys.map((k) => [k, k]));
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r) ?? r;
    return r;
  };
  for (const [a, b] of merges) {
    const [ra, rb] = [find(a), find(b)];
    if (ra !== rb) parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb);
  }
  return new Map(keys.map((k) => [k, find(k)]));
}

const byOrder = (a: EntityMention, b: EntityMention): number =>
  a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2];

/** Other surface forms and extracted aliases, most frequent first (ties: lexicographic), at most 12. */
function aliasesOf(
  forms: readonly (readonly [string, number])[],
  mentions: readonly EntityMention[],
  name: string,
): string[] {
  const counts = new Map(forms.slice(1).map(([f, n]) => [f, n] as const));
  for (const alias of mentions.flatMap((x) => x.aliases.map(trimForm)))
    counts.set(alias, (counts.get(alias) ?? 0) + 1);
  return [...counts.entries()]
    .filter(([a]) => a !== "" && a !== name)
    .toSorted((a, b) => b[1] - a[1] || compareText(a[0], b[0]))
    .slice(0, MERGE.maxAliases)
    .map(([a]) => a);
}

function mergeMentions(
  id: string,
  mentions: readonly EntityMention[],
  focusText: string,
): MergedEntity {
  const counts = new Map<string, number>();
  for (const x of mentions) counts.set(trimForm(x.name), (counts.get(trimForm(x.name)) ?? 0) + 1);
  const forms = [...counts.entries()].toSorted(
    (a, b) => b[1] - a[1] || b[0].length - a[0].length || (a[0] < b[0] ? -1 : 1),
  );
  const name = forms[0]?.[0] ?? trimForm((mentions[0] as EntityMention).name);
  const aliases = aliasesOf(forms, mentions, name);
  const ordered = mentions.toSorted(byOrder);
  const description = mentions
    .map((x) => x.description.slice(0, 300))
    .reduce((best, d) => (d.length > best.length ? d : best), "");
  const type = (ordered[0] as EntityMention).type;
  const base = {
    id,
    name,
    normalizedName: normalizeName(name),
    type,
    aliases,
    description,
    mentions: mentions.length,
    sourceRefs: ordered.slice(0, 5).map((x) => x.ref),
  };
  return { ...base, salience: entitySalience(base, focusText) };
}

function nameIndex(
  entities: readonly MergedEntity[],
  clustersByEntity: ReadonlyMap<string, readonly EntityMention[]>,
): Map<string, string> {
  const index = new Map<string, string>();
  const add = (id: string, forms: readonly string[]): void => {
    // A form that normalises to "" (no Latin letters or digits) must not catch every such name.
    for (const key of forms.map(normalizeName))
      if (key !== "" && !index.has(key)) index.set(key, id);
  };
  // Pass 1: names and member-mention names; pass 2: aliases, which never capture an exact name.
  for (const e of entities)
    add(e.id, [e.name, ...(clustersByEntity.get(e.id) ?? []).map((x) => x.name)]);
  for (const e of entities) add(e.id, e.aliases);
  return index;
}

function mergeRelations(
  mentions: readonly RelationMention[],
  index: ReadonlyMap<string, string>,
): MergedRelation[] {
  const merged = new Map<string, MergedRelation>();
  for (const r of mentions) {
    const s = index.get(normalizeName(r.source));
    const t = index.get(normalizeName(r.target));
    if (!s || !t || s === t) continue;
    const key = `${s}|${t}|${r.type}`;
    const prev = merged.get(key);
    merged.set(
      key,
      prev
        ? {
            ...prev,
            weight: prev.weight + 1,
            description:
              r.description.length > prev.description.length ? r.description : prev.description,
            sourceRefs: [...prev.sourceRefs, r.ref].slice(0, 3),
          }
        : {
            sourceId: s,
            targetId: t,
            type: r.type,
            description: r.description,
            weight: 1,
            sourceRefs: [r.ref],
          },
    );
  }
  return [...merged.values()];
}

function mergeFacts(
  mentions: readonly FactMention[],
  index: ReadonlyMap<string, string>,
  salienceOf: ReadonlyMap<string, number>,
): MergedFact[] {
  const merged = new Map<string, MergedFact>();
  for (const f of mentions) {
    const ids = f.entities
      .map((n) => index.get(normalizeName(n)))
      .filter((x): x is string => x !== undefined);
    const key = matchForm(f.statement);
    const prev = merged.get(key);
    const entityIds = [...new Set([...(prev?.entityIds ?? []), ...ids])];
    const base = prev ?? {
      statement: f.statement,
      quote: f.quote,
      confidence: f.confidence,
      ref: f.ref,
    };
    merged.set(key, {
      ...base,
      entityIds,
      salience: factSalience(
        entityIds.map((id) => salienceOf.get(id) ?? 0),
        base.confidence,
      ),
    });
  }
  return [...merged.values()];
}

/** Steps 3–7 of ENGINE §2.3: union-find over rule and analyst merges, canonical entities, relations, facts, truncation. */
export function buildGraph(input: {
  readonly plan: MergePlan;
  readonly sameDecisions: ReadonlySet<number>;
  readonly relations: readonly RelationMention[];
  readonly facts: readonly FactMention[];
  readonly focusText: string;
  readonly maxEntities: number;
  readonly newId: () => string;
}): GraphBuild {
  const modelMerges = input.plan.askPairs
    .filter((p) => input.sameDecisions.has(p.pair))
    .map((p) => [p.a, p.b] as const);
  const roots = unionFind(
    input.plan.clusters.map((c) => c.key),
    [...input.plan.autoMerges, ...modelMerges],
  );
  const groups = new Map<string, EntityMention[]>();
  for (const c of input.plan.clusters)
    groups.set(roots.get(c.key) ?? c.key, [
      ...(groups.get(roots.get(c.key) ?? c.key) ?? []),
      ...c.mentions,
    ]);
  const all = [...groups.entries()].map(([root, ms]) => ({
    root,
    ms,
    entity: mergeMentions(input.newId(), ms, input.focusText),
  }));
  const ranked = all.toSorted(
    (a, b) =>
      b.entity.salience - a.entity.salience ||
      compareText(a.entity.name, b.entity.name) ||
      compareText(a.root, b.root),
  );
  const kept = ranked.slice(0, input.maxEntities);
  const index = nameIndex(
    kept.map((k) => k.entity),
    new Map(kept.map((k) => [k.entity.id, k.ms])),
  );
  const salienceOf = new Map(kept.map((k) => [k.entity.id, k.entity.salience]));
  const mentionCount = input.plan.clusters.reduce((s, c) => s + c.mentions.length, 0);
  const keys = input.plan.clusters.map((c) => c.key);
  const ruleSets = new Set(unionFind(keys, input.plan.autoMerges).values()).size;
  return {
    entities: kept.map((k) => k.entity),
    relations: mergeRelations(input.relations, index),
    facts: mergeFacts(input.facts, index, salienceOf),
    truncated: ranked.length - kept.length,
    // Unions, not pairs: exact merges, then rule unions, then the analyst's unions on top of them.
    mergedByRule: mentionCount - ruleSets,
    mergedByModel: ruleSets - groups.size,
  };
}
