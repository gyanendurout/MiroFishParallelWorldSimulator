// lib/engine/rounds/settle.test.ts
import { describe, expect, it } from "vitest";

import { agentRecord, postRecord, stateRecord } from "@/tests/helpers/records";

import { settleState } from "./settle";

describe("settleState (ENGINE §10)", () => {
  const agent = agentRecord({ id: "me", index: 0, baseline: { awareness: 0, sentiment: 0, intent: 0.2, confidence: 0.5, stanceText: "x" } });
  const authors = new Map([["a2", agentRecord({ id: "a2", index: 1, actorRole: "brand", influenceTier: "macro" })], ["a3", agentRecord({ id: "a3", index: 2 })]]);
  const p2 = postRecord({ id: "p2", seq: 2, authorAgentId: "a2", sentiment: 0.6, mentionsSubject: true });
  const p3 = postRecord({ id: "p3", seq: 3, authorAgentId: "a3", sentiment: 0.3, authorIntent: 0.5 });
  const counts = new Map([["p2", { likes: 10, replies: 0, reposts: 0, quotes: 0 }], ["p3", { likes: 2, replies: 0, reposts: 0, quotes: 0 }]]);
  const input = { agent: { ...agent, attributes: { ...agent.attributes, stubbornness: 0.4 } }, authors, counts, items: [p2, p3], subjectItems: 1 };

  it("reproduces the §10.2 worked example for an inactive exposed agent", () => {
    const prev = stateRecord({ agentId: "me", round: 3, sentiment: 0.1, shadowSentiment: 0.1, intent: 0.3, shadowIntent: 0.3, awareness: 0, shadowAwareness: 0 });
    const next = settleState({ ...input, state: prev });
    // P2 (brand actor, infW 2.0, E 10) and P3 (nano, E 2) are both inside ε = 0.6: fj = 0.137259 as in ENGINE §10.2
    expect(next.sentiment).toBeCloseTo(0.137259, 6);
    expect(next.shadowSentiment).toBeCloseTo(0.137259, 6);
    expect(next.fjSentiment).toBeCloseTo(0.137259, 6);
    expect([next.awareness, next.aware]).toEqual([0.5, true]);
  });

  it("blends the guarded model value for an active agent and keeps the shadow numeric", () => {
    const prev = stateRecord({ agentId: "me", round: 3, sentiment: 0.1, shadowSentiment: 0.1, active: true, turnStatus: "ok", llmSentiment: 0.5, llmIntent: 0.3, llmAwareness: 0.9 });
    const next = settleState({ ...input, state: prev });
    expect(next.sentiment).toBeCloseTo(0.354904, 6);
    expect(next.shadowSentiment).toBeCloseTo(0.137259, 6);
    expect(next.awareness).toBeCloseTo(0.6 * 0.9 + 0.4 * 0.6, 12); // aNum from 0.2 with one subject item = 0.6
  });
});
