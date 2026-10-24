import { describe, expect, it } from "vitest";

import { PredictionSchema } from "@/lib/engine/schemas";

import { buildPredictions, confidenceWord, predictionConfidence } from "./predictions";

describe("predictions (ENGINE §17.4)", () => {
  it("scores confidence from the band width and replica count", () => {
    expect(predictionConfidence("intentMean", { median: 0.4, p10: 0.35, p90: 0.45, n: 5 })).toBeCloseTo(0.9, 12);
    expect(predictionConfidence("sentimentMean", { median: 0.1, p10: -0.1, p90: 0.3, n: 3 })).toBeCloseTo(0.8 * Math.sqrt(0.6), 12);
    expect(predictionConfidence("intentMean", { median: 0.4, p10: null, p90: null, n: 1 })).toBe(0.35);
    expect(predictionConfidence("counts.posts", { median: 40, p10: 35, p90: 45, n: 5 })).toBeCloseTo(0.75, 12);
    expect(predictionConfidence("virality", { median: 0.2, p10: 0, p90: 0.5, n: 5 })).toBeCloseTo(0.5, 12);
    expect([confidenceWord(0.75), confidenceWord(0.5), confidenceWord(0.49)]).toEqual(["High", "Moderate", "Low"]);
  });

  it("fills numbers from the finals, keeps the writer's basis and tops up to four predictions", () => {
    const band = { median: 0.4, p10: 0.35, p90: 0.45, n: 5 };
    const finals = { A: { intentMean: band, sentimentMean: band, awarenessRate: band, negShare: band } };
    const out = buildPredictions({ finals, picks: [{ metric: "intentMean", letter: "A", basis: "80 agents × 5 replicas, Day 8" }, { metric: "intentMean", letter: "A", basis: "dup" }] });
    expect(out.map((p) => p.metric)).toEqual(["intentMean", "sentimentMean", "awarenessRate", "negShare"]);
    expect(out[0]).toMatchObject({ label: "Purchase intent", letter: "A", median: 0.4, p10: 0.35, p90: 0.45, n: 5, unit: "score", confidenceWord: "High", basis: "80 agents × 5 replicas, Day 8", evidenceGrade: "E4" });
    expect(out.every((p) => PredictionSchema.safeParse(p).success)).toBe(true);
  });
});
