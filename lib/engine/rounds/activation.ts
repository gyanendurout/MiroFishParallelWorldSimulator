// lib/engine/rounds/activation.ts — tiered activation, idle forcing, cap priority, batches (ENGINE §7)
import { ACTIVATION, TIER_BASE, type ActivityTierName } from "../constants";
import { createRng, streamKey } from "../random";

export type ActivationAgent = {
  readonly index: number;
  readonly activityTier: ActivityTierName;
  readonly isActor: boolean;
  /** 0 when the agent was never LLM-active in this run. */
  readonly lastActiveRound: number;
  /** m_i (plan decision D16). */
  readonly mentioned: boolean;
};
export type ActivationDecision = {
  readonly index: number;
  readonly probability: number;
  readonly draw: number;
  readonly forced: boolean;
  readonly mentioned: boolean;
  readonly active: boolean;
};
export type ActivationResult = {
  readonly decisions: readonly ActivationDecision[];
  readonly selected: readonly number[];
  readonly batches: readonly (readonly number[])[];
};

/** hoursFactor(h, b) = (1 − (1 − b)^(h/12)) / b, so b · hoursFactor = P(≥ 1 activation in h hours). */
export function hoursFactor(hours: number, base: number): number {
  return (1 - (1 - base) ** (hours / 12)) / base;
}

/** p_i = min(0.98, b_i · hoursFactor(h_r, b_i) · (1 + 0.5·m_i)). */
export function activationProbability(
  tier: ActivityTierName,
  hours: number,
  mentioned: boolean,
): number {
  const base = TIER_BASE[tier];
  const boost = mentioned ? 1 + ACTIVATION.mentionBoost : 1;
  return Math.min(ACTIVATION.maxProbability, base * hoursFactor(hours, base) * boost);
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );
}

/** Cap classes: 2 = mentioned, 1 = forced, 0 = others. */
const capClass = (d: ActivationDecision): number => (d.mentioned ? 2 : d.forced ? 1 : 0);

type ActivationInput = {
  readonly runSeed: number;
  readonly round: number;
  readonly hours: number;
  readonly cap: number;
  readonly agents: readonly ActivationAgent[];
};

/** ENGINE §7: one draw per agent (index order) from `round:{r}:activation`; forcing; cap priority; batches of 20. */
export function selectActiveAgents(input: ActivationInput): ActivationResult {
  const rng = createRng(streamKey(input.runSeed, "round", input.round, "activation"));
  const ordered = input.agents.toSorted((a, b) => a.index - b.index);
  const decisions = ordered.map((a): ActivationDecision => {
    const probability = activationProbability(a.activityTier, input.hours, a.mentioned);
    const draw = rng.next();
    const forced =
      !a.isActor &&
      a.activityTier !== "lurker" &&
      input.round - a.lastActiveRound >= ACTIVATION.idleForcingRounds;
    const active = forced || draw < probability;
    return { index: a.index, probability, draw, forced, mentioned: a.mentioned, active };
  });
  const base = new Map(ordered.map((a) => [a.index, TIER_BASE[a.activityTier]]));
  const selected = decisions
    .filter((d) => d.active)
    .toSorted(
      (a, b) =>
        capClass(b) - capClass(a) ||
        (base.get(b.index) ?? 0) - (base.get(a.index) ?? 0) ||
        a.draw - b.draw ||
        a.index - b.index,
    )
    .slice(0, input.cap)
    .map((d) => d.index)
    .toSorted((a, b) => a - b);
  return { decisions, selected, batches: chunk(selected, ACTIVATION.batchSize) };
}
