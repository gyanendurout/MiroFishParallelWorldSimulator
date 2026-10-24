import { describe, expect, it } from "vitest";

import { demandTable, markerLabelPosition, psmMarkers, psmTable, revenueRows } from "./price-model";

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

describe("markerLabelPosition (marker labels stay inside the plot)", () => {
  it("alternates above and below in price order mid-plot", () => {
    expect([0, 1, 2, 3].map((index) => markerLabelPosition(index, 0.4))).toEqual([
      "top",
      "bottom",
      "top",
      "bottom",
    ]);
  });

  it("puts a marker near 0% label above it, clear of the price axis", () => {
    expect(markerLabelPosition(1, 0.02)).toBe("top");
  });

  it("puts a marker near 100% label below it, inside the plot", () => {
    expect(markerLabelPosition(0, 0.97)).toBe("bottom");
  });
});

describe("psmTable (table twin with the four points and the acceptable range)", () => {
  it("interleaves the computed points with the curve rows and ends with the range", () => {
    const table = psmTable(CURVES, { pmc: 150, opp: 200, ipp: null, pme: 250 });

    expect(table.rows.map((row) => [row.price, row.point])).toEqual([
      ["$100", ""],
      ["$150", "PMC · point of marginal cheapness"],
      ["$200", ""],
      ["$200", "OPP · optimal price point"],
      ["$250", "PME · point of marginal expensiveness"],
      ["$300", ""],
      ["$150–$250", "Acceptable range (PMC–PME)"],
    ]);
    expect(table.rows[1]).toMatchObject({
      tooCheap: "75%",
      tooCheap__sort: 0.75,
      price__sort: 150,
    });
    expect(table.columns.find((column) => column.key === "price")?.numeric).toBe(true);
  });

  it("omits the range when PMC or PME is missing", () => {
    const table = psmTable(CURVES, { pmc: null, opp: 200, ipp: null, pme: 250 });

    expect(table.rows.some((row) => row.point === "Acceptable range (PMC–PME)")).toBe(false);
  });
});

describe("demandTable (Gabor-Granger table twin)", () => {
  it("lists demand, revenue index and a Peak column with raw values for export", () => {
    const table = demandTable(revenueRows([100, 200], [0.6, 0.5], 200));

    expect(table.columns.map((column) => column.label)).toEqual([
      "Price",
      "Would buy",
      "Revenue index",
      "Peak",
    ]);
    expect(table.rows).toEqual([
      { price: "$100", price__sort: 100, demand: "60%", demand__sort: 0.6, revenue: 60, peak: "" },
      {
        price: "$200",
        price__sort: 200,
        demand: "50%",
        demand__sort: 0.5,
        revenue: 100,
        peak: "Peak",
      },
    ]);
  });
});
