import { describe, expect, it } from "vitest";

import { PanelResultsSchema } from "@/lib/engine/schemas";

import { createRng } from "../random";
import { computeGaborGranger } from "./gabor-granger";
import { maxdiffDesign, scoreMaxDiff } from "./maxdiff";
import { computePsm } from "./psm";

describe("interview math edge cases (review follow-ups)", () => {
  it("covers every item at least 3 times with 4 distinct items per set for K = 4..8", () => {
    for (let k = 4; k <= 8; k++) {
      for (let seed = 0; seed < 20; seed++) {
        const design = maxdiffDesign(k, createRng(`pws:${seed}:panel:0:maxdiff:${k}`));
        expect(design).toHaveLength(Math.ceil((3 * k) / 4));
        expect(design.every((set) => new Set(set).size === 4)).toBe(true);
        for (let i = 0; i < k; i++) {
          expect(design.flat().filter((x) => x === i).length).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it("ignores unmapped, non-member and identical best/worst picks when scoring", () => {
    const sets = [[0, 1, 2, 3]];
    const out = scoreMaxDiff({
      items: ["a", "b", "c", "d"],
      answers: [
        { segmentId: null, sets, best: [null], worst: [1] },
        { segmentId: null, sets, best: [0], worst: [0] },
        { segmentId: null, sets, best: [9], worst: [1] },
      ],
    });
    expect(out.items.every((s) => s.appearances === 0 && s.score === 50)).toBe(true);
    expect(PanelResultsSchema.shape.maxdiff.safeParse(out).success).toBe(true);
  });

  it("returns a null revenue-maximising price when nobody accepts any rung and excludes out-of-range ratings", () => {
    const { result, excluded } = computeGaborGranger({
      ladder: [1, 2, 3],
      respondents: [
        { agentIndex: 0, segmentId: null, ratings: [1, 1, 1] },
        { agentIndex: 1, segmentId: null, ratings: [9, 5, 5] },
      ],
    });
    expect([result.revenueMaxPrice, result.n, excluded, result.elasticities]).toEqual([null, 1, 1, [0, 0]]);
    expect(PanelResultsSchema.shape.gaborGranger.safeParse(result).success).toBe(true);
  });

  it("handles zero and one PSM respondents and stays fast for 1000", () => {
    const rng = createRng("pws:7:panel:0:bootstrap:q-psm");
    const empty = computePsm({ respondents: [], rng });
    expect([empty.opp, empty.n, empty.curves, empty.warning]).toEqual([null, 0, [], "too_few_answers"]);
    const one = computePsm({
      respondents: [{ agentIndex: 0, segmentId: null, tooCheap: 5, bargain: 10, gettingExpensive: 15, tooExpensive: 20 }],
      rng,
    });
    expect([one.pmc, one.opp, one.ipp, one.pme]).toEqual([6, 6, 11, 11]);
    const many = Array.from({ length: 1000 }, (_, i) => ({
      agentIndex: i,
      segmentId: null,
      tooCheap: 50 + (i % 50),
      bargain: 100 + (i % 80),
      gettingExpensive: 200 + (i % 90),
      tooExpensive: 300 + (i % 100),
    }));
    const started = performance.now();
    const big = computePsm({ respondents: many, rng });
    expect(performance.now() - started).toBeLessThan(6000);
    expect(PanelResultsSchema.shape.psm.safeParse(big).success).toBe(true);
  });
});
