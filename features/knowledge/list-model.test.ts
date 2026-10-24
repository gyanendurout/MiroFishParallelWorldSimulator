import { describe, expect, it } from "vitest";

import { entityRows, factsFor, relationGroups } from "./list-model";

const NODES = [
  { id: "p", name: "Paddle X", type: "product", salience: 9, mentions: 31, relations: 2 },
  { id: "r", name: "Rival Co", type: "brand", salience: 6, mentions: 22, relations: 1 },
  { id: "q", name: "Quick Co", type: "brand", salience: 2, mentions: 30, relations: 0 },
];

describe("entity list (FR-KG-04: graph and table list the same filtered set)", () => {
  it("filters by type and sorts", () => {
    expect(entityRows(NODES, { type: "brand", sort: "mentions" }).map((row) => row.id)).toEqual(["q", "r"]);
    expect(entityRows(NODES, { type: null, sort: "salience" }).map((row) => row.id)).toEqual(["p", "r", "q"]);
    expect(entityRows(NODES, { type: null, sort: "name" }).map((row) => row.id)).toEqual(["p", "q", "r"]);
  });

  it("finds the facts of an entity, most salient first", () => {
    const facts = [
      { id: "f1", statement: "MSRP $219", entityIds: ["p"], quote: "MSRP $219", seedDocumentId: "d1", salience: 0.4 },
      { id: "f2", statement: "Carbon face", entityIds: ["p", "r"], quote: "carbon face", seedDocumentId: "d1", salience: 0.9 },
      { id: "f3", statement: "Other", entityIds: ["r"], quote: "x", seedDocumentId: null, salience: 1 },
    ];

    expect(factsFor(facts, "p").map((fact) => fact.id)).toEqual(["f2", "f1"]);
  });

  it("groups relations by verb", () => {
    const links = [
      { source: "p", target: "r", type: "competes_with" },
      { source: "c", target: "p", type: "reviews" },
    ];
    const names = [
      { id: "p", name: "Paddle X" },
      { id: "r", name: "Rival Co" },
      { id: "c", name: "Coach Ana" },
    ];

    expect(relationGroups(links, names, "p")).toEqual([
      { verb: "competes_with", targets: [{ id: "r", name: "Rival Co" }] },
      { verb: "reviews", targets: [{ id: "c", name: "Coach Ana" }] },
    ]);
  });
});
