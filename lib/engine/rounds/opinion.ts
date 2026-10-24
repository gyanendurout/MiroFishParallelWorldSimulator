// lib/engine/rounds/opinion.ts — bounded-confidence Friedkin–Johnsen update and awareness (ENGINE §10)
import { OPINION } from "../constants";
import { clamp, clamp01 } from "../math";

export type ExposedSignal = {
  readonly signal: number;
  readonly authorWeight: number;
  readonly engagement: number;
};
export type FjInput = {
  readonly prev: number;
  readonly baseline: number;
  readonly lambda: number;
  readonly epsilon: number;
  readonly exposed: readonly ExposedSignal[];
};
export type Scale = "sentiment" | "intent";
export type OpinionInput = FjInput & {
  readonly scale: Scale;
  readonly active: boolean;
  /** The drift-guarded model value (ENGINE §9.3), null when inactive or not accepted. */
  readonly llm: number | null;
};
export type OpinionResult = { readonly next: number; readonly fj: number | null };
export type AwarenessInput = {
  readonly prev: number;
  readonly subjectItems: number;
  readonly active: boolean;
  readonly llm: number | null;
};

/** fj = (1 − λ)(prev + β·social) + λ·b; social over the gated set with w ∝ infW·(1 + ln(1 + E)). Unclamped. */
export function friedkinJohnsen(input: FjInput): number {
  const gated = input.exposed.filter((e) => Math.abs(e.signal - input.prev) <= input.epsilon);
  const raw = gated.map((e) => e.authorWeight * (1 + Math.log1p(e.engagement)));
  const total = raw.reduce((s, w) => s + w, 0);
  const social =
    total === 0
      ? 0
      : gated.reduce((s, e, i) => s + ((raw[i] ?? 0) / total) * (e.signal - input.prev), 0);
  return (1 - input.lambda) * (input.prev + OPINION.beta * social) + input.lambda * input.baseline;
}

const clampScale = (scale: Scale, v: number): number =>
  scale === "sentiment" ? clamp(v, -1, 1) : clamp01(v);

/** Blend rules of ENGINE §10.1; the shadow trajectory is the same call with active = false (§10.4). */
export function updateOpinion(input: OpinionInput): OpinionResult {
  const fj = input.exposed.length > 0 ? friedkinJohnsen(input) : null;
  if (input.active && input.llm !== null) {
    const blended = OPINION.alpha * input.llm + (1 - OPINION.alpha) * (fj ?? input.prev);
    return { next: clampScale(input.scale, blended), fj };
  }
  return fj === null ? { next: input.prev, fj: null } : { next: clampScale(input.scale, fj), fj };
}

/** aNum = a + (1 − a)(1 − (1 − κ)^n). */
export function numericAwareness(prev: number, subjectItems: number): number {
  return prev + (1 - prev) * (1 - (1 - OPINION.kappa) ** subjectItems);
}

/** Monotone awareness (ENGINE §10.3). */
export function updateAwareness(input: AwarenessInput): number {
  const aNum = numericAwareness(input.prev, input.subjectItems);
  const next =
    input.active && input.llm !== null
      ? Math.max(input.prev, OPINION.alpha * input.llm + (1 - OPINION.alpha) * aNum)
      : aNum;
  return clamp01(Math.max(input.prev, next));
}

export function isAware(awareness: number): boolean {
  return awareness >= OPINION.awareThreshold;
}

/** s_j for intent: the author's intent at creation, else clamp01(prev_I + 0.15·sentiment) (events, actors, narrator). */
export function intentSignal(input: {
  readonly authorIntent: number | null;
  readonly postSentiment: number;
  readonly prevIntent: number;
}): number {
  return (
    input.authorIntent ?? clamp01(input.prevIntent + OPINION.eventIntentSlope * input.postSentiment)
  );
}
