import { describe, expect, it } from "vitest";

import { assignColorSlots, diversityRows, selectAgents } from "./view-models";

const agent = (id: string, name: string, handle: string, segmentId: string, tier: string, sentiment: number, age: number) => ({
  id,
  name,
  handle,
  segmentId,
  influenceTier: tier,
  attributes: { age },
  baseline: { sentiment, intent: 0.2 },
});
const agents = [
  agent("1", "Dana Ruiz", "dinkdana", "club", "micro", 0.3, 41),
  agent("2", "Lee Park", "leep", "rec", "nano", -0.2, 29),
  agent("3", "Sam Okafor", "coachsam", "club", "macro", 0.1, 52),
];
const NONE = { query: "", segments: new Set<string>(), influence: null, sort: null };

describe("selectAgents (FR-WLD-11: filter by segment and tier, search)", () => {
  it("filters by segment and searches name or handle", () => {
    expect(selectAgents(agents, { ...NONE, segments: new Set(["club"]) }).map((a) => a.id)).toEqual(["1", "3"]);
    expect(selectAgents(agents, { ...NONE, query: "@leep" }).map((a) => a.id)).toEqual(["2"]);
  });

  it("filters by influence tier", () => {
    expect(selectAgents(agents, { ...NONE, influence: "macro" }).map((a) => a.id)).toEqual(["3"]);
  });

  it("sorts by stance", () => {
    const sort = { key: "sentiment", direction: "descending" } as const;
    expect(selectAgents(agents, { ...NONE, sort }).map((a) => a.id)).toEqual(["1", "3", "2"]);
  });

  it("sorts text ascending", () => {
    const sort = { key: "name", direction: "ascending" } as const;
    expect(selectAgents(agents, { ...NONE, sort }).map((a) => a.id)).toEqual(["1", "2", "3"]);
  });
});

describe("assignColorSlots (UI §7.2: slots by descending share, stable)", () => {
  it("keeps stored slots and assigns missing ones by share", () => {
    expect(
      assignColorSlots([
        { id: "a", share: 0.2 },
        { id: "b", share: 0.5, colorSlot: 1 },
        { id: "c", share: 0.3 },
      ]),
    ).toEqual({ b: 1, c: 2, a: 3 });
  });
});

describe("diversityRows", () => {
  it("writes the diversity audit in plain words", () => {
    const rows = diversityRows({
      ageSpan: [19, 74],
      regions: 4,
      influenceTiers: { nano: 68, micro: 10, macro: 2 },
      skepticShare: 0.12,
      baselineSentiment: { mean: 0.05, sd: 0.31 },
    });

    expect(rows).toEqual([
      { label: "Age span", value: "19–74" },
      { label: "Regions", value: "4" },
      { label: "Influence", value: "68 nano · 10 micro · 2 macro" },
      { label: "Skeptic share", value: "12%" },
      { label: "Stance spread", value: "SD 0.31" },
    ]);
  });
});
