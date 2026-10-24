// lib/engine/report/verdict.ts
import { VERDICT_LABELS, type Band, type Verdict, type VerdictInputs, type VerdictValue } from "@/lib/engine/schemas";

import { VERDICT } from "../constants";

export const VERDICT_ORDER = ["no_go", "limited_release", "conditional_go", "go"] as const satisfies readonly VerdictValue[];
export type VerdictCondition = Verdict["conditions"][number];
/** The same condition text as the mock report summary (lib/ai/mock/generators/analysis.ts). */
export const HUMAN_VALIDATION_CONDITION = "Validate with a human panel (150-300 per key segment) and an in-market test of 2-3 prices inside the acceptable range before committing";
/** ENGINE §17.5: every median null (no usable final round) → conditional_go with this condition (addendum T2.9a-b). */
export const INSUFFICIENT_EVIDENCE_CONDITION = "Insufficient simulated evidence — rerun with more replicas or agents";
const DEFAULT_CHANGE_MIND = ["A human panel reverses the direction of the simulated intent shift.", "Real reviewer and forum reactions differ from the simulated narratives."] as const;

const MAX_CONDITIONS = 8;
const MAX_CHANGE_MIND_CHARS = 200;
/** ENGINE §17.5: an override reason must cite at least one pack item. */
const PACK_MARKER = /\[\[[PN]\d+\]\]/;

const le = (v: number | null, t: number): boolean => v !== null && v <= t;
const ge = (v: number | null, t: number): boolean => v !== null && v >= t;
const rank = (v: VerdictValue): number => VERDICT_ORDER.indexOf(v);

const noEvidence = (i: VerdictInputs): boolean => i.sentiment.median === null && i.negShare.median === null && i.intentDelta.median === null;

/** ENGINE §17.5 rule, first match wins; a null median never satisfies a threshold. */
export function ruleVerdict(i: VerdictInputs): VerdictValue {
  if (noEvidence(i)) return "conditional_go";
  if (le(i.sentiment.median, VERDICT.noGoSentiment) || ge(i.negShare.median, VERDICT.noGoNegShare) || le(i.intentDelta.median, VERDICT.noGoIntentDelta)) return "no_go";
  const go = ge(i.sentiment.median, VERDICT.goSentiment) && le(i.negShare.median, VERDICT.goNegShare) && ge(i.intentDelta.median, VERDICT.goIntentDelta)
    && i.intentDelta.p10 !== null && i.intentDelta.p10 > 0 && i.redSegments.length === 0 && !i.risingNegative && i.replicas >= VERDICT.goMinReplicas;
  if (go) return "go";
  return i.redSegments.length >= 1 && i.goodSegments.length >= 1 ? "limited_release" : "conditional_go";
}

/** go needs human evidence (never in the MVP) and no open compliance condition. */
export function verdictCeiling(input: { readonly humanEvidenceAttached: boolean; readonly openCompliance: boolean }): VerdictValue {
  return input.humanEvidenceAttached && !input.openCompliance ? "go" : "conditional_go";
}

/** The writer may move the capped verdict one step, never above the ceiling; larger moves are clamped. */
export function applyOverride(capped: VerdictValue, ceiling: VerdictValue, requested: VerdictValue | null): { value: VerdictValue; clamped: boolean } {
  if (requested === null || requested === capped) return { value: capped, clamped: false };
  const oneStep = VERDICT_ORDER[rank(capped) + Math.sign(rank(requested) - rank(capped))] ?? capped;
  const value = rank(oneStep) > rank(ceiling) ? capped : oneStep;
  return { value, clamped: value !== requested };
}

/** The go thresholds per input (VerdictSchema: numeric thresholds). */
export function evidenceTable(i: VerdictInputs): Verdict["evidenceTable"] {
  const row = (metric: string, b: Band, threshold: number, passes: boolean) => ({ metric, letter: i.evaluatedLetter, median: b.median, p10: b.p10, p90: b.p90, threshold, passes });
  return [
    row("sentimentMean", i.sentiment, VERDICT.goSentiment, ge(i.sentiment.median, VERDICT.goSentiment)),
    row("negShare", i.negShare, VERDICT.goNegShare, le(i.negShare.median, VERDICT.goNegShare)),
    row("intentMean − baseline", i.intentDelta, VERDICT.goIntentDelta, ge(i.intentDelta.median, VERDICT.goIntentDelta) && (i.intentDelta.p10 ?? 0) > 0),
  ];
}

/** conditional_go and limited_release need ≥ 1 condition; under the E4 ceiling one of them is human validation. */
export function ensureConditions(value: VerdictValue, conditions: readonly VerdictCondition[], e4Ceiling: boolean): VerdictCondition[] {
  if (value !== "conditional_go" && value !== "limited_release") return conditions.slice(0, MAX_CONDITIONS);
  if (conditions.length > 0 && (!e4Ceiling || conditions.some((c) => c.kind === "human_validation"))) return conditions.slice(0, MAX_CONDITIONS);
  return [...conditions.slice(0, MAX_CONDITIONS - 1), { text: HUMAN_VALIDATION_CONDITION, kind: "human_validation", owner: null, evidenceRefs: [] }];
}

function withEvidenceCondition(inputs: VerdictInputs, conditions: readonly VerdictCondition[]): readonly VerdictCondition[] {
  if (!noEvidence(inputs) || conditions.some((c) => c.text === INSUFFICIENT_EVIDENCE_CONDITION)) return conditions;
  return [{ text: INSUFFICIENT_EVIDENCE_CONDITION, kind: "product", owner: null, evidenceRefs: [] }, ...conditions];
}

export type WriterVerdict = { readonly to: VerdictValue | null; readonly reason: string; readonly conditions: readonly VerdictCondition[]; readonly whatWouldChangeOurMind: readonly string[] };

export function finalizeVerdict(input: { readonly inputs: VerdictInputs; readonly humanEvidenceAttached: boolean; readonly writer: WriterVerdict }): { verdict: Verdict; clamped: boolean } {
  const ruleValue = ruleVerdict(input.inputs);
  const ceiling = verdictCeiling({ humanEvidenceAttached: input.humanEvidenceAttached, openCompliance: input.inputs.openCompliance });
  const capped = rank(ruleValue) > rank(ceiling) ? ceiling : ruleValue;
  const cites = PACK_MARKER.test(input.writer.reason);
  const moved = applyOverride(capped, ceiling, cites ? input.writer.to : null);
  const changeMind = [...input.writer.whatWouldChangeOurMind.map((t) => t.trim().slice(0, MAX_CHANGE_MIND_CHARS)).filter((t) => t !== ""), ...DEFAULT_CHANGE_MIND].slice(0, Math.max(2, Math.min(4, input.writer.whatWouldChangeOurMind.length)));
  return {
    verdict: {
      value: moved.value, label: VERDICT_LABELS[moved.value], ruleValue, ceilingApplied: capped !== ruleValue,
      override: moved.value === capped ? null : { from: capped, to: moved.value, reason: input.writer.reason.trim().slice(0, 400) },
      evaluatedLetter: input.inputs.evaluatedLetter, evidenceGrade: "E4", conditions: ensureConditions(moved.value, withEvidenceCondition(input.inputs, input.writer.conditions), !input.humanEvidenceAttached),
      evidenceTable: evidenceTable(input.inputs), whatWouldChangeOurMind: changeMind,
    },
    // an uncited move is refused; it is reported as clamped so the audit logs it (ENGINE §17.5)
    clamped: moved.clamped || (!cites && input.writer.to !== null && input.writer.to !== capped),
  };
}
