// lib/engine/knowledge/merge.test.ts
import { describe, expect, it } from "vitest";

import {
  buildGraph,
  planMerge,
  type EntityMention,
  type FactMention,
  type RelationMention,
} from "./merge";
import { entitySalience } from "./salience";

const ref = (chunk: number) => ({ seedDocumentId: "doc-1", chunkIndex: chunk, quote: `q${chunk}` });
const m = (
  name: string,
  type: EntityMention["type"],
  chunk: number,
  pos: number,
  aliases: string[] = [],
  description = "",
): EntityMention => ({ name, type, aliases, description, ref: ref(chunk), order: [0, chunk, pos] });
let counter = 0;
const ids = (): string => `e${++counter}`;

describe("merge (ENGINE §2.3)", () => {
  it('merges "Acme Paddles" + "ACME paddles," with summed mentions and both aliases', () => {
    const plan = planMerge([
      m("Acme Paddles", "brand", 0, 0, ["Acme"], "Maker of paddles"),
      m("ACME paddles,", "brand", 1, 0, ["Acme Co"], "A paddle maker based in Ohio"),
      m("Acme Paddles", "organization", 2, 0),
    ]);
    const graph = buildGraph({
      plan,
      sameDecisions: new Set(),
      relations: [],
      facts: [],
      focusText: "",
      maxEntities: 2000,
      newId: ids,
    });
    expect(graph.entities).toHaveLength(1);
    expect(graph.entities[0]).toMatchObject({
      name: "Acme Paddles",
      type: "brand",
      mentions: 3,
      description: "A paddle maker based in Ohio",
    });
    expect(graph.entities[0]?.aliases).toEqual(
      expect.arrayContaining(["ACME paddles", "Acme", "Acme Co"]),
    );
    expect(graph.entities[0]?.sourceRefs.map((r) => r.chunkIndex)).toEqual([0, 1, 2]);
  });

  it("auto-merges similarity ≥ 0.90 and sends 0.60–0.90 and token subsets to the analyst", () => {
    const plan = planMerge([
      m("Kestrel Apex Foam Pickleball Paddle", "product", 0, 0),
      m("Kestrel Apex Foam Pickleball Paddles", "product", 1, 0),
      m("Kestrel Paddles", "brand", 0, 1),
      m("Kestrel Paddle", "brand", 1, 1),
      m("Kestrel", "brand", 2, 1),
    ]);
    expect(plan.autoMerges).toHaveLength(1);
    expect(plan.askPairs.map((p) => [p.a, p.b])).toEqual([
      ["brand|kestrel paddle", "brand|kestrel paddles"],
      ["brand|kestrel", "brand|kestrel paddle"],
      ["brand|kestrel", "brand|kestrel paddles"],
    ]);
  });

  it("applies analyst decisions, re-points relations, drops self-loops and merges duplicates", () => {
    const plan = planMerge([
      m("Kestrel Paddles", "brand", 0, 0),
      m("Kestrel Paddle", "brand", 1, 0),
      m("Leader", "brand", 0, 1),
    ]);
    const relations: RelationMention[] = [
      {
        source: "Kestrel Paddles",
        target: "Leader",
        type: "competes_with",
        description: "short",
        ref: ref(0),
      },
      {
        source: "Kestrel Paddle",
        target: "Leader",
        type: "competes_with",
        description: "longer text",
        ref: ref(1),
      },
      {
        source: "Kestrel Paddle",
        target: "Kestrel Paddles",
        type: "same_as",
        description: "",
        ref: ref(1),
      },
    ];
    const facts: FactMention[] = [
      {
        statement: "Kestrel sells paddles.",
        entities: ["Kestrel Paddle"],
        quote: "q",
        confidence: 0.8,
        ref: ref(0),
      },
      {
        statement: "Kestrel  sells paddles.",
        entities: ["Kestrel Paddles"],
        quote: "q",
        confidence: 0.6,
        ref: ref(1),
      },
    ];
    const same = new Set(
      plan.askPairs.filter((p) => p.a === "brand|kestrel paddle").map((p) => p.pair),
    );
    const graph = buildGraph({
      plan,
      sameDecisions: same,
      relations,
      facts,
      focusText: "",
      maxEntities: 2000,
      newId: ids,
    });
    expect(graph.entities.map((e) => e.name).sort()).toEqual(["Kestrel Paddles", "Leader"]); // tie on count → longer form wins
    expect(graph.relations).toEqual([
      expect.objectContaining({ type: "competes_with", weight: 2, description: "longer text" }),
    ]);
    expect(graph.facts).toHaveLength(1);
    expect(graph.mergedByModel).toBe(1);
  });

  it("keeps the top maxEntities by salience and drops their relations", () => {
    const plan = planMerge([
      m("Kestrel", "brand", 0, 0),
      m("Kestrel", "brand", 1, 0),
      m("Austin", "place", 0, 1),
      m("Courtside", "community", 0, 2),
    ]);
    const relations: RelationMention[] = [
      { source: "Kestrel", target: "Austin", type: "based_in", description: "", ref: ref(0) },
    ];
    const graph = buildGraph({
      plan,
      sameDecisions: new Set(),
      relations,
      facts: [],
      focusText: "",
      maxEntities: 2,
      newId: ids,
    });
    expect(graph.entities.map((e) => e.name)).toEqual(["Kestrel", "Courtside"]);
    expect(graph.truncated).toBe(1);
    expect(graph.relations).toEqual([]);
  });

  it("keeps '&' and brackets in canonical names, so separate groups never share a normalised name", () => {
    // "Kestrel &" normalises to "kestrel and": cutting the "&" from its name would collide with "Kestrel".
    const plan = planMerge([
      m("Kestrel", "brand", 0, 0),
      m("Kestrel &", "brand", 1, 0),
      m("USA Pickleball (USAP),", "organization", 0, 1),
    ]);
    const graph = buildGraph({
      plan,
      sameDecisions: new Set(),
      relations: [],
      facts: [],
      focusText: "",
      maxEntities: 2000,
      newId: ids,
    });
    expect(graph.entities.map((e) => [e.name, e.normalizedName]).sort()).toEqual([
      ["Kestrel &", "kestrel and"],
      ["Kestrel", "kestrel"],
      ["USA Pickleball (USAP)", "usa pickleball usap"],
    ]);
  });

  it("never binds a relation through a name that normalises to nothing", () => {
    const plan = planMerge([m("Kestrel", "brand", 0, 0, ["東京"]), m("Leader", "brand", 0, 1)]);
    const relations: RelationMention[] = [
      { source: "東京", target: "Leader", type: "hosts", description: "", ref: ref(0) },
    ];
    const graph = buildGraph({
      plan,
      sameDecisions: new Set(),
      relations,
      facts: [],
      focusText: "",
      maxEntities: 2000,
      newId: ids,
    });
    expect(graph.relations).toEqual([]);
  });
});

describe("salience (ENGINE §2.3 step 6)", () => {
  it("is ln(1 + mentions) × type weight × 1.5 when named in the question", () => {
    const e = { name: "Acme Paddles", aliases: [], mentions: 3, type: "brand" as const };
    expect(entitySalience(e, "Will Acme Paddles win?")).toBeCloseTo(3.119162, 6);
    expect(entitySalience(e, "unrelated question")).toBeCloseTo(2.079442, 6);
  });
});
