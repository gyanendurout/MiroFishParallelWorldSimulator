// lib/engine/knowledge/merge.followups.test.ts — G2 review follow-ups (ENGINE §2.3 steps 3–7)
import { describe, expect, it } from "vitest";

import { createRng } from "@/lib/utils/rng";

import { MERGE } from "../constants";
import {
  buildGraph,
  planMerge,
  type Cluster,
  type EntityMention,
  type MergePlan,
  type RelationMention,
} from "./merge";
import { normalizeName, trigramSimilarity } from "./normalize";

const ref = (chunk: number) => ({ seedDocumentId: "doc-1", chunkIndex: chunk, quote: `q${chunk}` });
const m = (
  name: string,
  type: EntityMention["type"],
  chunk: number,
  aliases: string[] = [],
): EntityMention => ({
  name,
  type,
  aliases,
  description: "",
  ref: ref(chunk),
  order: [0, chunk, 0],
});
const sequentialIds = () => {
  let n = 0;
  return () => `e${++n}`;
};
const graphOf = (
  plan: MergePlan,
  extra: { same?: number[]; relations?: RelationMention[]; maxEntities?: number } = {},
) =>
  buildGraph({
    plan,
    sameDecisions: new Set(extra.same ?? []),
    relations: extra.relations ?? [],
    facts: [],
    focusText: "",
    maxEntities: extra.maxEntities ?? 2000,
    newId: sequentialIds(),
  });
const cluster = (type: EntityMention["type"], name: string, count = 1): Cluster => ({
  key: `${type}|${normalizeName(name)}`,
  type,
  normalizedName: normalizeName(name),
  mentions: Array.from({ length: count }, (_, i) => m(name, type, i)),
});

describe("numbered variants (ENGINE §2.3 step 3)", () => {
  it("never auto-merges names whose ordered digit tokens differ; asks the analyst instead", () => {
    const a = "Kestrel Apex Foam Pickleball Paddle Gen 2";
    const b = "Kestrel Apex Foam Pickleball Paddle Gen 3";
    expect(trigramSimilarity(normalizeName(a), normalizeName(b))).toBeGreaterThanOrEqual(
      MERGE.autoThreshold,
    );

    const plan = planMerge([m(a, "product", 0), m(b, "product", 1)]);

    expect(plan.autoMerges).toEqual([]);
    expect(plan.askPairs.map((p) => [p.a, p.b])).toEqual([
      [`product|${normalizeName(a)}`, `product|${normalizeName(b)}`],
    ]);
  });

  it("keeps year variants apart and still auto-merges names with the same digits", () => {
    const plan = planMerge([
      m("Pickleball Participation Report 2025", "concept", 0),
      m("Pickleball Participation Report 2026", "concept", 1),
      m("Kestrel Apex Foam Pickleball Paddle Gen 2", "product", 2),
      m("Kestrel Apex Foam Pickleball Padle Gen 2", "product", 3),
    ]);

    expect(plan.autoMerges).toEqual([
      [
        "product|kestrel apex foam pickleball paddle gen 2",
        "product|kestrel apex foam pickleball padle gen 2",
      ],
    ]);
    expect(plan.askPairs.map((p) => p.a)).toContain("concept|pickleball participation report 2025");
  });
});

describe("name index (ENGINE §2.3 step 5)", () => {
  it("never lets an alias capture another entity's exact name", () => {
    // "Kestrel Paddles" (more mentions, ranked first) carries the alias "Kestrel"; the analyst said
    // the two are different, so a relation naming "Kestrel" must bind to the entity named Kestrel.
    const plan = planMerge([
      m("Kestrel Paddles", "brand", 0, ["Kestrel"]),
      m("Kestrel Paddles", "brand", 1),
      m("Kestrel Paddles", "brand", 2),
      m("Kestrel", "brand", 3),
      m("Leader", "brand", 4),
    ]);
    const graph = graphOf(plan, {
      relations: [
        {
          source: "Kestrel",
          target: "Leader",
          type: "competes_with",
          description: "",
          ref: ref(3),
        },
      ],
    });
    const byName = new Map(graph.entities.map((e) => [e.name, e.id]));

    expect(graph.relations.map((r) => [r.sourceId, r.targetId])).toEqual([
      [byName.get("Kestrel"), byName.get("Leader")],
    ]);
  });
});

describe("merge counters count unions", () => {
  it("counts each joined set once, not each pair", () => {
    const clusters = [cluster("brand", "Aa", 2), cluster("brand", "Ab"), cluster("brand", "Ac")];
    const [a, b, c] = clusters.map((x) => x.key) as [string, string, string];
    const plan: MergePlan = {
      clusters,
      autoMerges: [
        [a, b],
        [b, c],
        [a, c],
      ],
      askPairs: [{ pair: 0, a, b: c, similarity: 0.7 }],
    };

    const graph = graphOf(plan, { same: [0] });

    // One exact merge (2 mentions of "Aa") + two unions; the analyst's pair was already joined.
    expect(graph.entities).toHaveLength(1);
    expect(graph.mergedByRule).toBe(3);
    expect(graph.mergedByModel).toBe(0);
  });

  it("counts an analyst merge that joins two sets", () => {
    const clusters = [cluster("brand", "Aa"), cluster("brand", "Ab")];
    const [a, b] = clusters.map((x) => x.key) as [string, string];
    const plan: MergePlan = {
      clusters,
      autoMerges: [],
      askPairs: [{ pair: 0, a, b, similarity: 0.7 }],
    };

    const graph = graphOf(plan, { same: [0] });

    expect([graph.mergedByRule, graph.mergedByModel]).toEqual([0, 1]);
  });
});

describe("ranking ties", () => {
  it("breaks a salience and name tie on the cluster key, whatever the input order", () => {
    const clusters = [cluster("product", "Nova"), cluster("brand", "Nova")];
    const keep = (cs: Cluster[]) =>
      graphOf({ clusters: cs, autoMerges: [], askPairs: [] }, { maxEntities: 1 }).entities.map(
        (e) => e.type,
      );

    expect(keep(clusters)).toEqual(["brand"]);
    expect(keep(clusters.toReversed())).toEqual(["brand"]);
  });
});

describe("alias cap (12, ENGINE §2.3 step 4)", () => {
  it("keeps the most frequent aliases when more than 12 forms exist", () => {
    const rare = Array.from({ length: 13 }, (_, i) => `Alias ${String.fromCharCode(65 + i)}`);
    const plan = planMerge([
      m("Kestrel", "brand", 0, [...rare, "Zz Kestrel"]),
      m("Kestrel", "brand", 1, ["Zz Kestrel"]),
      m("Kestrel", "brand", 2, ["Zz Kestrel"]),
    ]);

    const [entity] = graphOf(plan).entities;

    expect(entity?.aliases).toHaveLength(12);
    expect(entity?.aliases[0]).toBe("Zz Kestrel");
  });
});

describe("merge fuzz (property: determinism and unique keys)", () => {
  const WORDS = ["kestrel", "apex", "foam", "paddle", "pro", "gen", "2", "3", "club", "the", "co"];
  const TYPES: EntityMention["type"][] = ["brand", "product", "organization", "person"];
  const randomMentions = (seed: number): EntityMention[] => {
    const rng = createRng(`merge-fuzz:${seed}`);
    return Array.from({ length: rng.int(1, 40) }, (_, i) => {
      const words = Array.from({ length: rng.int(1, 4) }, () => rng.pick(WORDS));
      const aliases = rng.bernoulli(0.3) ? [rng.pick(WORDS)] : [];
      return m(words.join(rng.bernoulli(0.2) ? "  " : " "), rng.pick(TYPES), i, aliases);
    });
  };

  it("builds identical graphs twice and never repeats (type, normalizedName) or ids", () => {
    for (let seed = 0; seed < 60; seed++) {
      const mentions = randomMentions(seed);
      const plan = planMerge(mentions);
      const same = plan.askPairs.filter((p) => p.pair % 2 === 0).map((p) => p.pair);
      const first = graphOf(plan, { same, maxEntities: 25 });
      const second = graphOf(planMerge(mentions), { same, maxEntities: 25 });

      expect(second).toEqual(first);
      const keys = first.entities.map((e) => `${e.type}|${e.normalizedName}`);
      expect(new Set(keys).size).toBe(keys.length);
      expect(new Set(first.entities.map((e) => e.id)).size).toBe(first.entities.length);
      const total = plan.clusters.reduce((s, c) => s + c.mentions.length, 0);
      expect(first.mergedByRule + first.mergedByModel).toBe(
        total - first.entities.length - first.truncated,
      );
    }
  });
});
