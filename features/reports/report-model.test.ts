import { describe, expect, it } from "vitest";

import { bylineOf, CEILING_LINE, complianceRows, predictionRow, reportOutline, riskMeter, verdictView } from "./report-model";

const section = (id: string, title: string, status: "pending" | "writing" | "ok" | "failed" = "ok") => ({ id, title, status });

describe("reportOutline (UI §11.4 memo order)", () => {
  const memo = [section("verdict", "Verdict"), section("executive-summary", "Executive summary"), section("risks", "Risks", "writing"), section("recommendations", "Recommendations", "pending"), section("methodology", "Methodology, assumptions, limitations and cost")];

  it("adds the compliance gate after the risks and the pivot after the recommendations", () => {
    expect(reportOutline("launch_pricing_memo", memo).map((entry) => `${entry.number} ${entry.title}`)).toEqual([
      "1 Verdict", "2 Executive summary", "3 Risks", "4 Compliance and certification gate", "5 Recommendations",
      "6 Confidence: what would change our mind", "7 Methodology, assumptions, limitations and cost",
    ]);
  });

  it("gives derived entries their own anchors and their section's status", () => {
    expect(reportOutline("launch_pricing_memo", memo)[3]).toMatchObject({ anchor: "s-risks-compliance", sectionId: "risks", part: "compliance", status: "writing" });
  });

  it("keeps the engine order for other templates", () => {
    expect(reportOutline("market_pulse", [section("bottom-line", "Bottom line"), section("risks", "Risks")]).map((entry) => entry.anchor)).toEqual(["s-bottom-line", "s-risks"]);
  });
});

describe("verdictView (EN §17.5, UI §11.4 VerdictBanner)", () => {
  const verdict = {
    value: "conditional_go" as const, ruleValue: "go" as const, ceilingApplied: true, override: null,
    conditions: [{ text: "Calibration panel n ≥ 150", kind: "human_validation", owner: "Insights" }, { text: "Approved-list status confirmed", kind: "compliance", owner: null }],
  };

  it("reads the word, the 4-dot meter, the tone and the ceiling", () => {
    expect(verdictView(verdict)).toMatchObject({ label: "Conditional go", dots: 3, tone: "warning", ceiling: CEILING_LINE });
  });

  it("records the ceiling downgrade and tags compliance conditions as gating", () => {
    const view = verdictView(verdict);

    expect(view.changes).toEqual(["Go → Conditional go (E4 ceiling)"]);
    expect(view.conditions).toEqual([
      { number: 1, text: "Calibration panel n ≥ 150", owner: "Insights", gating: false },
      { number: 2, text: "Approved-list status confirmed", owner: "Owner not set", gating: true },
    ]);
  });

  it("records a writer override", () => {
    const view = verdictView({ ...verdict, value: "limited_release", ceilingApplied: false, override: { from: "conditional_go", to: "limited_release", reason: "Seniors reject the weight" } });

    expect(view.changes).toEqual(["Conditional go → Limited release (writer: Seniors reject the weight)"]);
  });

  it("never lets the ceiling line disappear, even for a no-go", () => {
    expect(verdictView({ ...verdict, value: "no_go", ruleValue: "no_go", ceilingApplied: false }).ceiling).toBe(CEILING_LINE);
  });
});

describe("predictionRow (UI §11.4 predictions)", () => {
  const base = { metric: "intentMean", label: "Intent, club players", letter: "A", n: 3, basis: "§4, Fig. 3", evidenceGrade: "E4" };

  it("formats a share with its band, range bar and confidence", () => {
    expect(predictionRow({ ...base, unit: "share", median: 0.27, p10: 0.23, p90: 0.31, confidence: 0.62, confidenceWord: "Moderate" })).toMatchObject({
      median: "27%", band: "23–31%", bar: { median: 0.27, low: 0.23, high: 0.31 }, confidence: "Moderate · 0.62", isLow: false,
    });
  });

  it("places a score on the −1…1 track and flags low confidence", () => {
    const row = predictionRow({ ...base, unit: "score", median: 0.12, p10: 0.04, p90: 0.19, confidence: 0.41, confidenceWord: "Low" });

    expect(row).toMatchObject({ median: "+0.12", band: "+0.04–0.19", isLow: true });
    expect(row.bar?.median).toBeCloseTo(0.56);
  });

  it("says when one replica gives no band", () => {
    expect(predictionRow({ ...base, n: 1, unit: "share", median: 0.3, p10: null, p90: null, confidence: 0.35, confidenceWord: "Low" })).toMatchObject({ band: "no band (1 replica)", bar: { low: null, high: null } });
  });

  it("draws no bar when there is no median", () => {
    expect(predictionRow({ ...base, unit: "share", median: null, p10: null, p90: null, confidence: 0.1, confidenceWord: "Low" }).bar).toBeNull();
  });
});

describe("compliance gate (G5), risk meters and byline", () => {
  it("sorts open conditions first as gating", () => {
    expect(complianceRows([{ text: "Weight within rules", open: false }, { text: "Approved-list status", open: true }])).toEqual([
      { text: "Approved-list status", status: "Open", gating: true, source: "—" },
      { text: "Weight within rules", status: "Met", gating: false, source: "—" },
    ]);
  });

  it("maps ordinal risk scales to filled dots", () => {
    expect(riskMeter("impact", "severe")).toEqual({ filled: 4, of: 4, label: "severe" });
    expect(riskMeter("proximity", "immediate")).toEqual({ filled: 3, of: 3, label: "immediate" });
    expect(riskMeter("recoverability", "easy")).toEqual({ filled: 1, of: 3, label: "easy" });
  });

  it("writes the byline readout (UI §5.6)", () => {
    expect(bylineOf({ agents: 60, days: 12, runs: 2, costUsd: 1.96, createdAt: "2026-10-18T10:00:00Z", timeZone: "UTC" })).toBe("60 agents · 12 days · 2 runs · $1.96 · Oct 18, 2026");
  });
});
