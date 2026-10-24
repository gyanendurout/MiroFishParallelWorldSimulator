// lib/engine/rounds/activation.test.ts
import { describe, expect, it } from "vitest";

import { createRng, streamKey } from "../random";
import {
  activationProbability,
  chunk,
  selectActiveAgents,
  type ActivationAgent,
} from "./activation";

const TIERS = ["heavy", "regular", "occasional", "lurker"] as const;

describe("activation probabilities (ENGINE §7)", () => {
  // ENGINE §7 prints these rounded to 3 decimals; exact values to 4 (24 h regular is exactly 0.7975).
  it.each([
    [6, [0.6838, 0.3292, 0.134, 0.0408]],
    [8, [0.7846, 0.4128, 0.1745, 0.0541]],
    [12, [0.9, 0.55, 0.25, 0.08]],
    [24, [0.98, 0.7975, 0.4375, 0.1536]], // heavy capped at 0.98 (plan decision D5)
  ])("%i h rounds give the documented table", (hours, expected) => {
    TIERS.forEach((t, i) =>
      expect(activationProbability(t, hours, false)).toBeCloseTo(expected[i] ?? 0, 4),
    );
  });

  it("boosts mentioned agents by 50% up to the 0.98 cap", () => {
    expect(activationProbability("regular", 12, true)).toBeCloseTo(0.825, 12);
    expect(activationProbability("heavy", 12, true)).toBe(0.98);
  });
});

describe("selectActiveAgents", () => {
  const agents: ActivationAgent[] = [
    { index: 0, activityTier: "heavy", isActor: false, lastActiveRound: 6, mentioned: false },
    { index: 1, activityTier: "occasional", isActor: false, lastActiveRound: 0, mentioned: false },
    { index: 2, activityTier: "lurker", isActor: false, lastActiveRound: 0, mentioned: true },
    { index: 3, activityTier: "regular", isActor: false, lastActiveRound: 5, mentioned: false },
    { index: 4, activityTier: "heavy", isActor: false, lastActiveRound: 6, mentioned: false },
  ];

  it("forces non-lurkers idle for 6 rounds and draws once per agent in index order", () => {
    const result = selectActiveAgents({ runSeed: 42, round: 7, hours: 24, cap: 40, agents });
    const rng = createRng(streamKey(42, "round", 7, "activation"));
    expect(result.decisions.map((d) => d.draw)).toEqual(agents.map(() => rng.next()));
    expect(result.decisions.map((d) => d.forced)).toEqual([false, true, false, false, false]);
    expect(result.decisions.map((d) => d.active)).toEqual(
      result.decisions.map((d) => d.forced || d.draw < d.probability),
    );
  });

  it("draws in index order whatever the input order", () => {
    const shuffled = [agents[3], agents[0], agents[4], agents[2], agents[1]] as ActivationAgent[];
    const a = selectActiveAgents({ runSeed: 42, round: 7, hours: 24, cap: 40, agents });
    const b = selectActiveAgents({ runSeed: 42, round: 7, hours: 24, cap: 40, agents: shuffled });
    expect(b).toEqual(a);
  });

  it("keeps mentioned, then forced, then others by tier base, draw and index under the cap", () => {
    const all = agents.map((a) => ({ ...a, lastActiveRound: a.index === 1 ? 0 : 6 }));
    const result = selectActiveAgents({ runSeed: 42, round: 7, hours: 24, cap: 3, agents: all });
    const active = result.decisions.filter((d) => d.active).map((d) => d.index);
    // Hand-ranked: class 2 = mentioned agent 2 (if active); class 1 = forced agent 1; then
    // heavy (0.90) before regular (0.55), ties by draw ascending.
    const order = active.toSorted((x, y) => {
      const dx = result.decisions[x];
      const dy = result.decisions[y];
      const cls = (i: number) => (i === 2 ? 2 : i === 1 ? 1 : 0);
      const base = (i: number) => ({ 0: 0.9, 1: 0.25, 2: 0.08, 3: 0.55, 4: 0.9 })[i] ?? 0;
      return cls(y) - cls(x) || base(y) - base(x) || (dx?.draw ?? 0) - (dy?.draw ?? 0) || x - y;
    });
    expect(result.selected).toEqual(order.slice(0, 3).toSorted((x, y) => x - y));
    expect(result.selected).toContain(1);
  });

  it("matches the plan's hand-checked cap example (seed 42, round 7, cap 3)", () => {
    expect(
      selectActiveAgents({ runSeed: 42, round: 7, hours: 24, cap: 3, agents }).selected,
    ).toEqual([1, 2, 4]);
  });

  it("puts a mentioned agent ahead of a forced one when the cap is 1", () => {
    const pair: ActivationAgent[] = [
      { index: 0, activityTier: "heavy", isActor: false, lastActiveRound: 0, mentioned: false },
      { index: 1, activityTier: "heavy", isActor: false, lastActiveRound: 9, mentioned: true },
    ];
    // 24 h heavy + mention = 0.98: agent 1 is active unless its draw ≥ 0.98.
    const result = selectActiveAgents({ runSeed: 5, round: 10, hours: 24, cap: 1, agents: pair });
    const mentionedActive = result.decisions[1]?.active === true;
    expect(result.selected).toEqual(mentionedActive ? [1] : [0]);
  });

  it("splits the selected agents into batches of ≤ 20 in index order", () => {
    const many: ActivationAgent[] = Array.from({ length: 45 }, (_, index) => ({
      index,
      activityTier: "heavy",
      isActor: false,
      lastActiveRound: 0,
      mentioned: false,
    }));
    // round 6 with no earlier activity forces every non-lurker, so all 45 are selected
    const result = selectActiveAgents({ runSeed: 1, round: 6, hours: 12, cap: 120, agents: many });
    expect(result.batches.map((b) => b.length)).toEqual([20, 20, 5]);
    expect(result.batches.flat()).toEqual(many.map((a) => a.index));
    expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
  });

  it("never forces lurkers or named actors", () => {
    const idle: ActivationAgent[] = [
      { index: 0, activityTier: "lurker", isActor: false, lastActiveRound: 0, mentioned: false },
      { index: 1, activityTier: "heavy", isActor: true, lastActiveRound: 0, mentioned: false },
    ];
    const result = selectActiveAgents({ runSeed: 3, round: 10, hours: 6, cap: 40, agents: idle });
    expect(result.decisions.map((d) => d.forced)).toEqual([false, false]);
  });
});
