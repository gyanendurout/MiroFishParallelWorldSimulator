import { describe, expect, it } from "vitest";

import { EvidencePackSchema, normalizeCharts } from "@/lib/engine/schemas";
import { evidencePack } from "@/tests/helpers/records";

import { computeGaborGranger } from "../interview/gabor-granger";
import { computePsm } from "../interview/psm";
import { createRng } from "../random";
import { buildChartTables, chartContext } from "./charts";

const draft = { id: "intent", type: "trajectory" as const, title: "Intent rises fastest at $299", caption: "Median and 10–90% band", series: [{ key: "A:intentMean", label: "$249", band: true }], x: { kind: "round" as const, label: "Round" }, y: { label: "Intent", unit: "score" as const, min: 0, max: null } };

describe("chart tables (ENGINE §17.9, addendum G14)", () => {
  const pack = evidencePack();
  const tables = buildChartTables(pack);

  it("exposes series, hist, sov, segment, lift and psm tables", () => {
    expect(EvidencePackSchema.safeParse(pack).success).toBe(true);
    expect(Object.keys(tables).filter((k) => !k.includes(":hist:") && !k.includes(":sov:")).sort()).toEqual(
      ["A:intentMean", "A:intentMean:IMP", "B:intentMean", "hist:A:sentiment", "lift:intentMean", "psm:I1:bargain", "psm:I1:gettingExpensive", "psm:I1:tooCheap", "psm:I1:tooExpensive", "seg:A:awarenessRate", "seg:A:intentMean", "seg:A:intentTop2Box", "seg:A:negShare", "seg:A:sentimentMean", "sov:A"].sort(),
    );
    expect(tables["hist:A:sentiment"]?.points.map((p) => p.x)).toEqual(["−1 to −0.6", "−0.6 to −0.2", "−0.2 to 0.2", "0.2 to 0.6", "0.6 to 1"]);
    expect(tables["sov:A"]?.points.map((p) => p.x)).toEqual(["subject", "leader-flagship"]);
    expect(tables["lift:intentMean"]?.points).toEqual([{ x: "B", median: 0.12, p10: 0.05, p90: 0.2, n: 3 }]);
    expect(tables["psm:I1:bargain"]?.points.map((p) => p.x)).toEqual([199, 249, 299]);
  });

  it("feeds Phase 1's normalizeCharts: the table keys are the known series and the base is filled by code", () => {
    const ctx = chartContext(pack, "n = 12 agents × 3 replicas, Day 1");
    const { charts, dropped } = normalizeCharts([draft, { ...draft, id: "nope", series: [{ key: "A:nope", label: "x", band: false }] }, { ...draft, id: "axis", x: { kind: "price", label: "Price" } }], ctx);
    expect(charts).toEqual([{ ...draft, y: { label: "Intent", unit: "score", min: 0 }, base: "n = 12 agents × 3 replicas, Day 1" }]);
    expect(dropped).toEqual([{ chartId: "nope", reason: "unknown_series" }, { chartId: "axis", reason: "incompatible_axis" }]);
  });

  it("builds psm:* and gg:* tables from the T2.10 panel outputs, skips malformed panel results and is deterministic", () => {
    const respondents = [100, 120, 140, 160, 180].map((tc, i) => ({ agentIndex: i, segmentId: null, tooCheap: tc, bargain: tc + 40, gettingExpensive: tc + 60, tooExpensive: tc + 100 }));
    const psm = computePsm({ respondents, rng: createRng("pws:7:panel:0:bootstrap:q-psm") });
    const { result: gg } = computeGaborGranger({ ladder: [199, 249, 299], respondents: [0, 1, 2].map((i) => ({ agentIndex: i, segmentId: null, ratings: [5, 4 - i, 1] })) });
    const base = evidencePack();
    const panels = [{ ...base.panels[0]!, ref: "I2", psm, gaborGranger: gg }, { ...base.panels[0]!, ref: "I3", psm: { curves: "broken" }, gaborGranger: { ladder: [1] } }];
    const withPanels = evidencePack({ panels });
    expect(EvidencePackSchema.safeParse(withPanels).success).toBe(true);
    const t = buildChartTables(withPanels);
    expect(Object.keys(t).filter((k) => k.startsWith("psm:") || k.startsWith("gg:")).sort()).toEqual(["gg:I2:demand", "gg:I2:revenue", "psm:I2:bargain", "psm:I2:gettingExpensive", "psm:I2:tooCheap", "psm:I2:tooExpensive"]);
    expect(t["gg:I2:demand"]?.points.map((p) => [p.x, p.median])).toEqual(gg.ladder.map((price, k) => [price, gg.demand[k]]));
    expect(t["psm:I2:tooCheap"]?.points).toHaveLength(psm.curves.length);
    expect(JSON.stringify(buildChartTables(withPanels))).toBe(JSON.stringify(t));
    for (const table of Object.values(t)) expect(table.points.every((p) => typeof p.n === "number" && (p.median === null || Number.isFinite(p.median)))).toBe(true);
  });
});
