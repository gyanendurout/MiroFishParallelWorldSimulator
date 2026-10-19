import { describe, expect, it } from "vitest";

import { psmMarkers, revenueRows, spreadLabels } from "./price-model";

const CURVES = [100, 200, 300].map((price) => ({
  price,
  tooCheap: (300 - price) / 200,
  bargain: (300 - price) / 200,
  gettingExpensive: (price - 100) / 200,
  tooExpensive: (price - 100) / 200,
}));

describe("psmMarkers (UI §11.6: PMC, OPP, IPP, PME as labelled signal dots)", () => {
  it("places each marker on its crossing curve", () => {
    const markers = psmMarkers(CURVES, { pmc: 200, opp: 200, ipp: 200, pme: 200 });

    expect(markers.map((marker) => [marker.key, marker.label, marker.share])).toEqual([
      ["PMC", "PMC $200", 0.5],
      ["OPP", "OPP $200", 0.5],
      ["IPP", "IPP $200", 0.5],
      ["PME", "PME $200", 0.5],
    ]);
  });

  it("skips markers the panel could not compute", () => {
    expect(
      psmMarkers(CURVES, { pmc: null, opp: 200, ipp: null, pme: null }).map((marker) => marker.key),
    ).toEqual(["OPP"]);
  });
});

describe("revenueRows (Gabor-Granger revenue index p·D(p), peak = 100)", () => {
  it("indexes revenue to the peak and flags the revenue-maximising price", () => {
    const rows = revenueRows([199, 249, 299, 333], [0.6, 0.5, 0.3, 0.2], 249);

    expect(rows.map((row) => row.revenue)).toEqual([96, 100, 72, 53]);
    expect(rows.filter((row) => row.isPeak).map((row) => row.price)).toEqual([249]);
  });
});

describe("spreadLabels (end labels never overlap)", () => {
  it("pushes labels apart to the minimum gap, keeping their order", () => {
    const spread = spreadLabels(
      [
        { key: "tooCheap", value: 0.01 },
        { key: "bargain", value: 0.03 },
        { key: "tooExpensive", value: 0.86 },
        { key: "gettingExpensive", value: 0.99 },
      ],
      0.08,
    );

    expect(spread).toEqual({
      tooCheap: 0.01,
      bargain: 0.09,
      tooExpensive: 0.86,
      gettingExpensive: 0.99,
    });
  });

  it("leaves well-separated labels where they are", () => {
    expect(
      spreadLabels(
        [
          { key: "a", value: 0.2 },
          { key: "b", value: 0.6 },
        ],
        0.08,
      ),
    ).toEqual({ a: 0.2, b: 0.6 });
  });
});
