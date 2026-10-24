// lib/engine/rounds/turn.ts — the engine half of ENGINE §9.3: drift guard (rule 9) and fallback turn (rule 10)
import type { AgentTurn } from "@/lib/engine/schemas";

import { DRIFT } from "../constants";
import { clamp, clamp01 } from "../math";

/** The agent's state at the end of round r − 1 (agent_states), the reference of rules 8–10. */
export type PrevState = {
  readonly awareness: number;
  readonly sentiment: number;
  readonly intent: number;
  readonly stanceText: string;
  readonly confidence: number;
};

/** Rule 9: |move| ≤ base + per·|e|; a move against the sign of e is limited to 0.05. */
export function driftGuard(
  prev: number,
  reported: number,
  evidence: number,
  base: number,
  per: number,
): number {
  const delta = base + per * Math.abs(evidence);
  const bounded = clamp(reported, prev - delta, prev + delta);
  if (evidence > 0) return Math.max(bounded, prev - DRIFT.againstEvidenceLimit);
  if (evidence < 0) return Math.min(bounded, prev + DRIFT.againstEvidenceLimit);
  return bounded;
}

/** Rule 9 on a normalised turn: the guarded values become llm_sentiment / llm_intent; an empty stance keeps the previous one (D48). */
export function guardTurn(turn: AgentTurn, prev: PrevState): AgentTurn {
  const { evidence } = turn.state;
  const sentiment = clamp(
    driftGuard(
      prev.sentiment,
      turn.state.sentiment,
      evidence,
      DRIFT.sentimentBase,
      DRIFT.sentimentPerEvidence,
    ),
    -1,
    1,
  );
  const intent = clamp01(
    driftGuard(prev.intent, turn.state.intent, evidence, DRIFT.intentBase, DRIFT.intentPerEvidence),
  );
  const stanceText = turn.state.stanceText === "" ? prev.stanceText : turn.state.stanceText;
  return { ...turn, state: { ...turn.state, sentiment, intent, stanceText } };
}

/** Rule 10: no actions, the previous state, evidence 0 (turn_status fallback). */
export function fallbackTurn(prev: PrevState): AgentTurn {
  return {
    innerThought: "",
    actions: [{ type: "none" }],
    state: { ...prev, evidence: 0 },
    memoryNote: "",
  };
}
