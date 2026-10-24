// lib/engine/rounds/turn.test.ts
import { describe, expect, it } from "vitest";

import { AgentTurnSchema, type AgentTurn } from "@/lib/engine/schemas";

import { driftGuard, fallbackTurn, guardTurn, type PrevState } from "./turn";

const prev: PrevState = {
  awareness: 0.6,
  sentiment: 0.1,
  intent: 0.2,
  stanceText: "Curious about it",
  confidence: 0.5,
};
const turn = (state: Partial<AgentTurn["state"]>): AgentTurn => ({
  innerThought: "thinking",
  actions: [{ type: "none" }],
  memoryNote: "note",
  state: {
    awareness: 0.9,
    sentiment: 0.9,
    intent: 0.9,
    stanceText: "Sold on it",
    confidence: 1,
    evidence: 2,
    ...state,
  },
});

describe("drift guard and fallback (ENGINE §9.3 rules 9–10)", () => {
  it("bounds each move by δ = base + per·|evidence| (sentiment 0.10 + 0.15·|e|, intent 0.05 + 0.075·|e|)", () => {
    const strong = guardTurn(turn({}), prev).state;
    expect(strong.sentiment).toBeCloseTo(0.5, 12);
    expect(strong.intent).toBeCloseTo(0.4, 12);
    expect([strong.evidence, strong.stanceText]).toEqual([2, "Sold on it"]);
    const flat = guardTurn(turn({ evidence: 0 }), prev).state;
    expect(flat.sentiment).toBeCloseTo(0.2, 12);
    expect(flat.intent).toBeCloseTo(0.25, 12);
  });

  it("accepts the worked example's model sentiment 0.50 within 0.10 ± 0.40 (ENGINE §10.2)", () => {
    expect(guardTurn(turn({ sentiment: 0.5, evidence: 2 }), prev).state.sentiment).toBeCloseTo(
      0.5,
      12,
    );
  });

  it("limits a move against the sign of the evidence to 0.05", () => {
    expect(driftGuard(0.1, -0.5, 1, 0.1, 0.15)).toBeCloseTo(0.05, 12);
    expect(driftGuard(0.1, 0.5, -1, 0.1, 0.15)).toBeCloseTo(0.15, 12);
    expect(
      guardTurn(turn({ sentiment: -0.9, intent: 0, evidence: 1 }), prev).state.intent,
    ).toBeCloseTo(0.15, 12);
  });

  it("keeps guarded values on their scales", () => {
    const low: PrevState = { ...prev, intent: 0.02, sentiment: -0.98 };
    const out = guardTurn(turn({ sentiment: -1, intent: 0, evidence: -2 }), low).state;
    expect(out.intent).toBe(0);
    expect(out.sentiment).toBe(-1);
  });

  it("keeps the previous stance when the model leaves it empty, and the rest of the turn as it is", () => {
    const t = {
      ...turn({ stanceText: "" }),
      actions: [{ type: "like" as const, targetId: "00000000-0000-7000-8000-000000000001" }],
    };
    const out = guardTurn(t, prev);
    expect(out.state.stanceText).toBe("Curious about it");
    expect([
      out.actions,
      out.innerThought,
      out.memoryNote,
      out.state.awareness,
      out.state.confidence,
    ]).toEqual([t.actions, "thinking", "note", 0.9, 1]);
    expect(AgentTurnSchema.safeParse(out).success).toBe(true);
  });

  it("returns the fallback turn with the previous state and evidence 0", () => {
    expect(fallbackTurn(prev)).toEqual({
      innerThought: "",
      actions: [{ type: "none" }],
      state: { ...prev, evidence: 0 },
      memoryNote: "",
    });
    expect(AgentTurnSchema.safeParse(fallbackTurn(prev)).success).toBe(true);
  });
});
