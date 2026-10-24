import { describe, expect, it } from "vitest";

import { RUN_PRESETS } from "@/lib/templates";

import { presetFacts, presetLine } from "./preset-facts";

describe("presetFacts (UI §11.1 preset table)", () => {
  it("lists quick, standard and thorough with Lane A's sizes and the typical cost bands", () => {
    expect(presetFacts(RUN_PRESETS)).toEqual([
      { id: "quick", label: "Quick", size: 40, replicas: 1, rounds: 8, costBand: "≈ $0.05" },
      {
        id: "standard",
        label: "Standard",
        size: 80,
        replicas: 3,
        rounds: 16,
        costBand: "≈ $0.5–0.9",
      },
      {
        id: "thorough",
        label: "Thorough",
        size: 150,
        replicas: 5,
        rounds: 20,
        costBand: "≈ $2.5–4",
      },
    ]);
  });

  it("writes the compact readout line", () => {
    const [, standard] = presetFacts(RUN_PRESETS);

    expect(standard && presetLine(standard)).toBe("80 · 3× · 16 rd");
  });
});
