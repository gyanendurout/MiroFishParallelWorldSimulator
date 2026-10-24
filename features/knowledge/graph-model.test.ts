import { describe, expect, it } from "vitest";

import {
  cycleNeighbor,
  findSubject,
  labelIds,
  nearestInDirection,
  neighborsOf,
  nodeRadius,
  selectionAnnouncement,
  toGraphData,
} from "./graph-model";

const DTO = {
  nodes: [
    { id: "p", name: "Paddle X", type: "product", salience: 9, mentions: 31, aliases: [], description: "", isSubject: true },
    { id: "r", name: "Rival Co", type: "brand", salience: 6, mentions: 22, aliases: [], description: "" },
    { id: "c", name: "Coach Ana", type: "person", salience: 1, mentions: 4, aliases: [], description: "" },
  ],
  links: [
    { id: "l1", source: "p", target: "r", type: "competes_with" },
    { id: "l2", source: "c", target: "p", type: "reviews" },
  ],
};

describe("toGraphData", () => {
  it("returns fresh node objects with family, relations and the subject flag (the library mutates them)", () => {
    const graph = toGraphData(DTO);

    expect(graph.nodes[0]).toMatchObject({ id: "p", family: "product", relations: 2, isSubject: true });
    expect(graph.nodes[1]?.family).toBe("organization");
    expect(graph.nodes[0]).not.toBe(DTO.nodes[0]);
  });
});

describe("rendering rules (UI §5.3)", () => {
  it("scales radius 4–14 px by √salience", () => {
    expect(nodeRadius(9, 9)).toBe(14);
    expect(nodeRadius(0, 9)).toBe(4);
    expect(nodeRadius(3, 0)).toBe(4);
  });

  it("labels the top by salience plus hovered, selected and neighbours", () => {
    const nodes = toGraphData(DTO).nodes;
    const focus = { hoveredId: "c", selectedId: null, neighborIds: [] };

    expect([...labelIds(nodes, focus, 1)].sort()).toEqual(["c", "p"]);
  });

  it("finds the subject by the scenario's hint, else the most salient product", () => {
    expect(findSubject(DTO.nodes, "rival co")).toBe("r");
    expect(findSubject(DTO.nodes, null)).toBe("p");
  });
});

describe("keyboard (UI §9.3)", () => {
  const placed = [
    { id: "a", x: 0, y: 0 },
    { id: "right", x: 10, y: 1 },
    { id: "up", x: 1, y: -10 },
    { id: "far", x: 50, y: 0 },
  ];

  it("moves to the nearest node in the arrow's direction", () => {
    expect(nearestInDirection(placed, "a", "right")).toBe("right");
    expect(nearestInDirection(placed, "a", "up")).toBe("up");
    expect(nearestInDirection(placed, "a", "left")).toBeNull();
  });

  it("cycles neighbours with N and Shift+N", () => {
    expect(cycleNeighbor(["b", "c", "d"], "c", 1)).toBe("d");
    expect(cycleNeighbor(["b", "c", "d"], "b", -1)).toBe("d");
    expect(cycleNeighbor(["b"], null, 1)).toBe("b");
    expect(cycleNeighbor([], null, 1)).toBeNull();
  });

  it("announces the selection", () => {
    const node = { name: "Paddle X", type: "product", relations: 14 };

    expect(selectionAnnouncement(node, 2, 214)).toBe("Paddle X, product, 14 relations, 3 of 214");
  });

  it("lists neighbours in either direction once", () => {
    expect(neighborsOf(DTO.links, "p").sort()).toEqual(["c", "r"]);
  });
});
