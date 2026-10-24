// lib/engine/rounds/opinion.test.ts
import { describe, expect, it } from "vitest";

import {
  friedkinJohnsen,
  intentSignal,
  isAware,
  numericAwareness,
  updateAwareness,
  updateOpinion,
} from "./opinion";

// ENGINE §10.2: prev 0.10, baseline 0, λ 0.4; P1 (0.80, infW 2.5, E 3) is outside the 0.6 gate.
const exposed = [
  { signal: 0.8, authorWeight: 2.5, engagement: 3 },
  { signal: 0.6, authorWeight: 2.0, engagement: 10 },
  { signal: 0.3, authorWeight: 1.0, engagement: 2 },
];
const base = { prev: 0.1, baseline: 0, lambda: 0.4, epsilon: 0.6 };

describe("Friedkin–Johnsen with a bounded-confidence gate (ENGINE §10.1–10.2)", () => {
  it("reproduces the worked example at 1e-9", () => {
    // Hand: w2 = 2·(1 + ln 11) = 6.795791, w3 = 1·(1 + ln 3) = 2.098612; social = (6.795791·0.5 +
    // 2.098612·0.2) / 8.894403 = 0.429216; fj = 0.6·(0.1 + 0.3·0.429216) = 0.137258834.
    expect(friedkinJohnsen({ ...base, exposed })).toBeCloseTo(0.137258834, 9);
    const inactive = updateOpinion({
      ...base,
      exposed,
      scale: "sentiment",
      active: false,
      llm: null,
    });
    expect(inactive.next).toBeCloseTo(0.137258834, 9);
    expect(inactive.fj).toBeCloseTo(0.137258834, 9);
    const active = updateOpinion({ ...base, exposed, scale: "sentiment", active: true, llm: 0.5 });
    expect(active.next).toBeCloseTo(0.354903534, 9);
  });

  it("excludes P1 by the gate (|0.8 − 0.1| > 0.6) and keeps a signal exactly on the gate", () => {
    expect(friedkinJohnsen({ ...base, exposed })).toBeCloseTo(
      friedkinJohnsen({ ...base, exposed: exposed.slice(1) }),
      12,
    );
    const onGate = [{ signal: 0.7, authorWeight: 1, engagement: 0 }];
    // social = 0.6 → fj = 0.6·(0.1 + 0.18) = 0.168
    expect(friedkinJohnsen({ ...base, exposed: onGate })).toBeCloseTo(0.168, 12);
  });

  it("pulls only toward the baseline when every exposed item is gated out", () => {
    const far = [{ signal: -0.9, authorWeight: 2, engagement: 5 }];
    // social = 0 → fj = 0.6·0.1 + 0.4·0.3 = 0.18
    expect(friedkinJohnsen({ ...base, baseline: 0.3, exposed: far })).toBeCloseTo(0.18, 12);
  });

  it("keeps an unexposed inactive agent unchanged and blends an unexposed active agent with prev", () => {
    expect(
      updateOpinion({ ...base, exposed: [], scale: "sentiment", active: false, llm: null }),
    ).toEqual({ next: 0.1, fj: null });
    expect(
      updateOpinion({ ...base, exposed: [], scale: "sentiment", active: true, llm: 0.5 }).next,
    ).toBeCloseTo(0.6 * 0.5 + 0.4 * 0.1, 12);
  });

  it("treats an active agent without a model value like an inactive one", () => {
    const result = updateOpinion({ ...base, exposed, scale: "sentiment", active: true, llm: null });
    expect(result.next).toBeCloseTo(0.137258834, 9);
  });

  it("clamps sentiment to [−1, 1] and intent to [0, 1]", () => {
    const intent = updateOpinion({
      prev: 0.95,
      baseline: 1,
      lambda: 0.1,
      epsilon: 0.3,
      exposed: [{ signal: 1, authorWeight: 1, engagement: 0 }],
      scale: "intent",
      active: true,
      llm: 1.4,
    });
    expect(intent.next).toBe(1);
    const sentiment = updateOpinion({
      ...base,
      prev: -0.9,
      exposed: [],
      scale: "sentiment",
      active: true,
      llm: -2,
    });
    expect(sentiment.next).toBe(-1);
  });

  it("uses the author intent signal when known, else prev + 0.15·sentiment", () => {
    expect(intentSignal({ authorIntent: 0.42, postSentiment: 1, prevIntent: 0.1 })).toBe(0.42);
    expect(intentSignal({ authorIntent: null, postSentiment: 0.6, prevIntent: 0.1 })).toBeCloseTo(
      0.19,
      12,
    );
    expect(intentSignal({ authorIntent: null, postSentiment: -1, prevIntent: 0.05 })).toBe(0);
  });
});

describe("awareness (ENGINE §10.3)", () => {
  it("is monotone: 0 → 0.5 after one subject item, 0.2 → 0.8 after two", () => {
    expect(updateAwareness({ prev: 0, subjectItems: 1, active: false, llm: null })).toBe(0.5);
    expect(updateAwareness({ prev: 0.2, subjectItems: 2, active: false, llm: null })).toBeCloseTo(
      0.8,
      12,
    );
    expect(updateAwareness({ prev: 0.7, subjectItems: 0, active: true, llm: 0.1 })).toBe(0.7);
    expect(isAware(0.5)).toBe(true);
    expect(isAware(0.4999)).toBe(false);
  });

  it("blends an active agent's model awareness with the numeric value", () => {
    // aNum = 0.5; next = max(0, 0.6·0.9 + 0.4·0.5) = 0.74
    expect(updateAwareness({ prev: 0, subjectItems: 1, active: true, llm: 0.9 })).toBeCloseTo(
      0.74,
      12,
    );
    expect(numericAwareness(0.3, 0)).toBe(0.3);
  });
});
