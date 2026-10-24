import { describe, expect, it } from "vitest";

import { PanelResultsSchema } from "@/lib/engine/schemas";

import { computeGaborGranger, ggValue, monotoneRatings } from "./gabor-granger";

const ladder = [199, 249, 299, 333];
const g = (i: number, ratings: (number | null)[]) => ({ agentIndex: i, segmentId: i < 3 ? "IMP" : "VALUE", ratings });

describe("Gabor-Granger (ENGINE §18.5)", () => {
  it("repairs ratings to be non-increasing and takes the highest accepted price", () => {
    expect(monotoneRatings([4, 2, 4, 1])).toEqual([4, 2, 2, 1]);
    expect([ggValue(ladder, [5, 4, 2, 1]), ggValue(ladder, [4, 2, 4, 1]), ggValue(ladder, [2, 1, 1, 1])]).toEqual([249, 199, 0]);
  });

  it("builds a non-increasing demand curve, the revenue index and the revenue-maximising price ($199)", () => {
    const { result: gg, excluded } = computeGaborGranger({ ladder, respondents: [g(0, [5, 4, 2, 1]), g(1, [5, 5, 4, 3]), g(2, [4, 2, 4, 1]), g(3, [2, 1, 1, 1]), g(4, [5, 5, 5, 4]), g(5, [5, null, 3, 1])] });
    expect([gg.n, excluded, gg.demand]).toEqual([5, 1, [0.8, 0.6, 0.4, 0.2]]);
    expect(gg.revenue.map((v) => Number(v.toFixed(1)))).toEqual([159.2, 149.4, 119.6, 66.6]);
    expect(gg.revenueMaxPrice).toBe(199);
    expect(gg.elasticities[0]).toBeCloseTo((-0.2 / 0.7) / (50 / 224), 9);
    expect(gg.bySegment.IMP?.n).toBe(3);
    expect(PanelResultsSchema.shape.gaborGranger.safeParse(gg).success).toBe(true);
  });
});
