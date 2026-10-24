import { describe, expect, it } from "vitest";

import { PanelResultsSchema } from "@/lib/engine/schemas";

import { createRng } from "../random";
import { maxdiffDesign, scoreMaxDiff } from "./maxdiff";

describe("MaxDiff-lite (ENGINE §18.6)", () => {
  it("shows S = ceil(3K/4) sets of 4 distinct items from a seeded rotation, every item at least 3 times", () => {
    const design = maxdiffDesign(5, createRng("pws:7:panel:0:maxdiff:3"));
    expect(design).toHaveLength(4);
    expect(design.every((set) => new Set(set).size === 4)).toBe(true);
    expect([0, 1, 2, 3, 4].every((i) => design.flat().filter((x) => x === i).length >= 3)).toBe(true);
    expect(maxdiffDesign(5, createRng("pws:7:panel:0:maxdiff:3"))).toEqual(design);
  });

  it("scores (best − worst) / appearances and reports it on 0–100", () => {
    const sets = [[0, 1, 2, 3], [1, 2, 3, 0]];
    const out = scoreMaxDiff({ items: ["spin", "power", "price", "warranty"], answers: [{ segmentId: "IMP", sets, best: [0, 0], worst: [3, 2] }, { segmentId: "VALUE", sets, best: [2, 2], worst: [0, 0] }] });
    expect(out.items.map((s) => [s.label, s.score, s.appearances])).toEqual([["spin", 50, 4], ["power", 50, 4], ["price", 62.5, 4], ["warranty", 37.5, 4]]);
    expect(out.bySegment.IMP?.[0]).toEqual({ label: "spin", score: 100 });
    expect(PanelResultsSchema.shape.maxdiff.safeParse(out).success).toBe(true);
  });
});
