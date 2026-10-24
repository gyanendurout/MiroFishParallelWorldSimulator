import { describe, expect, it } from "vitest";

import { PanelResultsSchema } from "@/lib/engine/schemas";

import { createRng } from "../random";
import { computePsm, crossing, psmCurves, type PsmRespondent } from "./psm";

const r = (i: number, tc: number, ch: number, ex: number, te: number): PsmRespondent => ({ agentIndex: i, segmentId: i % 2 === 0 ? "IMP" : "VALUE", tooCheap: tc, bargain: ch, gettingExpensive: ex, tooExpensive: te });
// Five ordered answers 20 dollars apart (hand-computed crossings below) plus one order violation.
const respondents = [r(0, 100, 140, 160, 200), r(1, 120, 160, 180, 220), r(2, 140, 180, 200, 240), r(3, 160, 200, 220, 260), r(4, 180, 220, 240, 280), r(5, 200, 150, 220, 260)];

describe("Van Westendorp PSM (ENGINE §18.4, GLOSSARY convention)", () => {
  it("uses falling TooCheap/Bargain and rising GettingExpensive/TooExpensive on a $1 grid", () => {
    const curves = psmCurves(respondents.slice(0, 5));
    expect([curves[0]?.price, curves.at(-1)?.price]).toEqual([100, 280]);
    expect(curves.find((c) => c.price === 160)).toEqual({ price: 160, tooCheap: 0.4, bargain: 0.8, gettingExpensive: 0.2, tooExpensive: 0 });
  });

  it("finds PMC 161, OPP 181, IPP 181, PME 201, excludes the order violation and warns below 30 answers", () => {
    const psm = computePsm({ respondents, rng: createRng("pws:7:panel:0:bootstrap:q-psm") });
    expect([psm.pmc, psm.opp, psm.ipp, psm.pme, psm.n, psm.excluded, psm.warning]).toEqual([161, 181, 181, 201, 5, 1, "too_few_answers"]);
    expect(Object.values(psm.intervals).every((iv) => iv === null || iv.p10 <= iv.p90)).toBe(true);
    expect(psm.bySegment.IMP?.n).toBe(3);
    expect(PanelResultsSchema.shape.psm.safeParse(psm).success).toBe(true);
  });

  it("reports a crossing that starts at or below zero at the first grid price (D27)", () => {
    expect(crossing([{ price: 50, tooCheap: 0.1, bargain: 0, gettingExpensive: 0.3, tooExpensive: 0 }], "tooCheap", "gettingExpensive")).toBe(50);
  });
});
