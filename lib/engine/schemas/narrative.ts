import { z } from "zod";

import { NarrativeMomentumEnum, NarrativeStanceEnum } from "./enums";
import { clamp01, cleanText, roundTo, truncate, uniqueStrings } from "./normalize";

/* ---- risk assessment (narratives.risk, DATA_MODEL.md section 5) ---- */
export const RISK_PROBABILITIES = ["low", "medium", "high"] as const;
export const RISK_IMPACTS = ["low", "medium", "high", "severe"] as const;
export const RISK_PROXIMITIES = ["immediate", "near", "later"] as const;
export const RISK_RECOVERABILITY = ["easy", "moderate", "hard"] as const;
/** Label to value mappings of ENGINE.md section 14. */
export const PROBABILITY_VALUES = { low: 0.15, medium: 0.4, high: 0.7 } as const;
export const PROXIMITY_DAYS = { immediate: 1, near: 3, later: 7 } as const;

export const RiskAssessmentSchema = z.object({
  probability: z.enum(RISK_PROBABILITIES),
  probabilityValue: z.number().min(0).max(1),
  impact: z.enum(RISK_IMPACTS),
  proximity: z.enum(RISK_PROXIMITIES),
  proximityDays: z.number().min(0),
  recoverability: z.enum(RISK_RECOVERABILITY),
  leadingIndicator: z.string().max(120),
  mitigation: z.string().max(160),
});
export type RiskAssessment = z.infer<typeof RiskAssessmentSchema>;

/* ---- narratives (ENGINE.md section 14) ---- */
const NarrativeLLMFields = {
  title: z.string(),
  summary: z.string(),
  stance: NarrativeStanceEnum,
  segmentsDriving: z.array(z.string()).describe("up to 3 segment ids"),
  representativePostRefs: z.array(z.string()).describe("1 to 5 post refs such as P12"),
  momentum: NarrativeMomentumEnum,
  shareOfPosts: z.number().describe("0 to 1"),
};
export const NarrativeSetLLMSchema = z.object({
  narratives: z.array(z.object(NarrativeLLMFields)),
  risks: z.array(
    z.object({
      ...NarrativeLLMFields,
      probability: z.enum(RISK_PROBABILITIES),
      impact: z.enum(RISK_IMPACTS),
      proximity: z.enum(RISK_PROXIMITIES),
      recoverability: z.enum(RISK_RECOVERABILITY),
      leadingIndicator: z.string(),
      mitigation: z.string(),
    }),
  ),
});
export type NarrativeSetLLM = z.infer<typeof NarrativeSetLLMSchema>;

export const NarrativeItemSchema = z.object({
  title: z.string().min(1).max(80),
  summary: z.string().max(400),
  stance: NarrativeStanceEnum,
  segmentsDriving: z.array(z.string()).max(3),
  representativePostIds: z.array(z.uuid()).min(1).max(5),
  momentum: NarrativeMomentumEnum,
  shareOfPosts: z.number().min(0).max(1),
});
export const NarrativeSetSchema = z.object({
  narratives: z.array(NarrativeItemSchema).max(5),
  risks: z.array(NarrativeItemSchema.extend({ risk: RiskAssessmentSchema })).max(3),
  removedRefs: z.array(z.string()),
});
export type NarrativeItem = z.infer<typeof NarrativeItemSchema>;
export type NarrativeSet = z.infer<typeof NarrativeSetSchema>;
export interface NarrativeSetContext {
  /** Post ref (P1...) to post id for the posts in the prompt. */
  readonly postRefs: ReadonlyMap<string, string>;
  readonly segmentIds: readonly string[];
}

type RawItem = NarrativeSetLLM["narratives"][number];
type RawRisk = NarrativeSetLLM["risks"][number];
interface ItemResult {
  readonly item: NarrativeItem | null;
  readonly removed: readonly string[];
}

/** Maps refs to post ids (unknown refs are reported); an item left without a valid post is dropped. */
function normalizeItem(raw: RawItem, ctx: NarrativeSetContext): ItemResult {
  const refs = uniqueStrings(raw.representativePostRefs.map((ref) => cleanText(ref).toUpperCase()));
  const removed = refs.filter((ref) => !ctx.postRefs.has(ref));
  const ids = refs.flatMap((ref) => ctx.postRefs.get(ref) ?? []);
  const title = truncate(cleanText(raw.title), 80);
  if (ids.length === 0 || title === "") return { item: null, removed };
  const segments = uniqueStrings(raw.segmentsDriving.map((s) => cleanText(s).toUpperCase()));
  const item: NarrativeItem = {
    title,
    summary: truncate(cleanText(raw.summary), 400),
    stance: raw.stance,
    segmentsDriving: segments.filter((s) => ctx.segmentIds.includes(s)).slice(0, 3),
    representativePostIds: ids.slice(0, 5),
    momentum: raw.momentum,
    shareOfPosts: clamp01(raw.shareOfPosts),
  };
  return { item, removed };
}

function toRisk(raw: RawRisk): RiskAssessment {
  return {
    probability: raw.probability,
    probabilityValue: PROBABILITY_VALUES[raw.probability],
    impact: raw.impact,
    proximity: raw.proximity,
    proximityDays: PROXIMITY_DAYS[raw.proximity],
    recoverability: raw.recoverability,
    leadingIndicator: truncate(cleanText(raw.leadingIndicator), 120),
    mitigation: truncate(cleanText(raw.mitigation), 160),
  };
}

/** Scales shares down so they sum to at most 1. */
function capShares<T extends { shareOfPosts: number }>(items: readonly T[]): T[] {
  const total = items.reduce((sum, item) => sum + item.shareOfPosts, 0);
  if (total <= 1) return [...items];
  return items.map((item) => ({ ...item, shareOfPosts: roundTo(item.shareOfPosts / total, 6) }));
}

export function normalizeNarrativeSet(
  raw: NarrativeSetLLM,
  ctx: NarrativeSetContext,
): NarrativeSet {
  const narrativeResults = raw.narratives.map((n) => normalizeItem(n, ctx));
  const riskResults = raw.risks.map((r) => ({ raw: r, ...normalizeItem(r, ctx) }));
  const narratives = narrativeResults.flatMap((r) => (r.item ? [r.item] : [])).slice(0, 5);
  const risks = riskResults
    .flatMap((r) => (r.item ? [{ ...r.item, risk: toRisk(r.raw) }] : []))
    .slice(0, 3);
  const removedRefs = uniqueStrings(
    [...narrativeResults, ...riskResults].flatMap((r) => r.removed),
  );
  return NarrativeSetSchema.parse({ narratives: capShares(narratives), risks, removedRefs });
}
