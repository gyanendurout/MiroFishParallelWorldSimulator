// lib/engine/metrics/aggregate.test.ts
import { describe, expect, it } from "vitest";

import { GroupAggregateSchema, SCALAR_METRIC_KEYS, SEGMENT_METRIC_KEYS } from "@/lib/engine/schemas";
import { roundMetrics } from "@/tests/helpers/records";

import { aggregateGroup, band, finalRound, scalarValue } from "./aggregate";
import { classify, computeLift } from "./lift";

describe("bands and aggregation (ENGINE §15)", () => {
  it("uses type-7 quantiles: 0.30, 0.34, 0.41 → 0.34 [0.308, 0.396]; n = 1 has no band", () => {
    const b = band([0.41, 0.3, 0.34, null]);
    expect(b.n).toBe(3);
    expect(b.median).toBeCloseTo(0.34, 12);
    expect(b.p10).toBeCloseTo(0.308, 12);
    expect(b.p90).toBeCloseTo(0.396, 12);
    expect(band([0.5])).toEqual({ median: 0.5, p10: null, p90: null, n: 1 });
    expect(band([])).toEqual({ median: null, p10: null, p90: null, n: 0 });
  });

  it("reads scalar keys, with shareOfVoice.subject as the cumulative share (D20)", () => {
    const m = roundMetrics({ round: 3, shareOfVoice: { round: { subject: 0.9 }, cumulative: { subject: 0.4 }, mentions: { subject: 4 } } });
    expect(scalarValue(m, "shareOfVoice.subject")).toBe(0.4);
    expect(scalarValue(m, "numericOnly.intentMean")).toBe(0.3);
  });

  it("aggregates per round and per segment; final = the last round every replica settled", () => {
    const replica = (i: number, last: number, intent: number) => ({ runId: `00000000-0000-7000-8000-00000000000${i}`, rounds: Array.from({ length: last + 1 }, (_, round) => roundMetrics({ round, simDay: round + 1, intentMean: intent + round / 100 })) });
    const replicas = [replica(0, 3, 0.3), replica(1, 3, 0.34), replica(2, 2, 0.41)];
    const g = aggregateGroup(replicas, "2026-10-18T12:00:00.000Z");
    expect(finalRound(replicas)).toBe(2);
    expect(g.byRound.map((r) => [r.round, r.n])).toEqual([[0, 3], [1, 3], [2, 3], [3, 2]]);
    expect(g.final.intentMean.median).toBeCloseTo(0.36, 12);
    expect(g.bySegment.A?.map((r) => r.n)).toEqual([3, 3, 3, 2]);
    expect([g.replicasUsed, g.replicaIds.map((id) => id.slice(-1))]).toEqual([3, ["0", "1", "2"]]);
  });

  it("emits every scalar and segment key, so the exhaustive band records parse (T1.2: z.record over an enum)", () => {
    const g = aggregateGroup([{ runId: "00000000-0000-7000-8000-000000000001", rounds: [roundMetrics({ round: 0 }), roundMetrics({ round: 1 })] }], "2026-10-18T12:00:00.000Z");
    expect(Object.keys(g.final)).toEqual([...SCALAR_METRIC_KEYS]);
    expect(Object.keys(g.bySegment.A?.[1]?.metrics ?? {})).toEqual([...SEGMENT_METRIC_KEYS]);
    expect(GroupAggregateSchema.safeParse(g).success).toBe(true);
  });
});

describe("relative lift (ENGINE §15, D21)", () => {
  it("pairs replicas by index and uses the ratio for rates", () => {
    const lift = computeLift({
      metric: "intentMean", paired: true,
      baseline: [{ replicaIndex: 0, value: 0.4 }, { replicaIndex: 1, value: 0.42 }, { replicaIndex: 2, value: 0.38 }],
      variant: [{ replicaIndex: 0, value: 0.44 }, { replicaIndex: 1, value: 0.45 }, { replicaIndex: 2, value: 0.4 }],
    });
    expect(lift.kind).toBe("ratio");
    expect(lift.median).toBeCloseTo(0.03 / 0.42, 9);
    expect(lift.p10).toBeCloseTo(0.0563909774, 9);
    expect(lift.classification).toBe("clear_gain");
  });

  it("uses the delta for signed metrics, all combinations when unpaired, and needs a band to classify", () => {
    const paired = computeLift({ metric: "sentimentMean", paired: true, baseline: [{ replicaIndex: 0, value: 0.1 }, { replicaIndex: 1, value: 0.2 }], variant: [{ replicaIndex: 0, value: 0.05 }, { replicaIndex: 1, value: 0.25 }] });
    expect([paired.kind, paired.classification]).toEqual(["delta", "no_clear_difference"]);
    const unpaired = computeLift({ metric: "sentimentMean", paired: false, baseline: [{ replicaIndex: 0, value: 0.1 }, { replicaIndex: 1, value: 0.2 }], variant: [{ replicaIndex: 0, value: 0.3 }] });
    expect([unpaired.n, unpaired.paired, unpaired.classification]).toEqual([2, false, "clear_gain"]);
    expect(computeLift({ metric: "negShare", paired: true, baseline: [{ replicaIndex: 0, value: 0.2 }], variant: [{ replicaIndex: 0, value: 0.5 }] }).classification).toBe("no_clear_difference");
    expect([classify(0.01, 0.2), classify(-0.3, -0.01), classify(-0.1, 0.1)]).toEqual(["clear_gain", "clear_loss", "no_clear_difference"]);
  });
});

describe("band bounds and empty segments", () => {
  it("never leaves the range of its inputs (float noise from interpolation)", () => {
    const top = 1;
    const b = band([top, top, top, top]);
    expect([b.median, b.p10, b.p90]).toEqual([1, 1, 1]);
    const noisy = band([0.1, 0.2, 0.3]);
    expect(noisy.p10).toBeGreaterThanOrEqual(0.1);
    expect(noisy.p90).toBeLessThanOrEqual(0.3);
  });

  it("writes the null band for every key of a segment no replica reports, and for no replicas at all", () => {
    const g = aggregateGroup([{ runId: "00000000-0000-7000-8000-000000000001", rounds: [roundMetrics({ round: 0, sentimentMean: null })] }], "2026-10-18T12:00:00.000Z");
    expect(g.final.sentimentMean).toEqual({ median: null, p10: null, p90: null, n: 0 });
    expect(GroupAggregateSchema.safeParse(g).success).toBe(true);
    const none = aggregateGroup([], "2026-10-18T12:00:00.000Z");
    expect([none.replicasUsed, none.byRound, none.bySegment, Object.keys(none.final)]).toEqual([0, [], {}, [...SCALAR_METRIC_KEYS]]);
    expect(GroupAggregateSchema.safeParse(none).success).toBe(true);
  });

  it("fills a segment missing from one replica with null bands, keeping all five keys", () => {
    const a = { runId: "00000000-0000-7000-8000-000000000001", rounds: [roundMetrics({ round: 0 })] };
    const b = { runId: "00000000-0000-7000-8000-000000000002", rounds: [roundMetrics({ round: 0, bySegment: {} })] };
    const g = aggregateGroup([a, b], "2026-10-18T12:00:00.000Z");
    expect(g.bySegment.A?.[0]?.metrics.intentMean.n).toBe(1);
    expect(Object.keys(g.bySegment.A?.[0]?.metrics ?? {})).toEqual([...SEGMENT_METRIC_KEYS]);
    expect(GroupAggregateSchema.safeParse(g).success).toBe(true);
  });
});
