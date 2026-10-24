import { z } from "zod";

import {
  CHART_UNITS,
  ChartSpecLLMSchema,
  ChartSpecSchema,
  normalizeCharts,
  type ChartContext,
  type DroppedChart,
} from "./chart-spec";
import { ErrorInfoSchema, IsoDateTimeSchema, UnitSchema, UsdSchema } from "./common";
import {
  EvidenceGradeEnum,
  VariantLetterEnum,
  VerdictValueEnum,
  type VariantLetter,
} from "./enums";
import { SCALAR_METRIC_KEYS, ScalarMetricKeyEnum, type ScalarMetricKey } from "./metrics";
import {
  PROXIMITY_DAYS,
  RISK_IMPACTS,
  RISK_PROBABILITIES,
  RISK_PROXIMITIES,
  RISK_RECOVERABILITY,
  RiskAssessmentSchema,
} from "./narrative";
import { clamp01, cleanMarkdown, cleanText, textList, truncate, uniqueBy } from "./normalize";

/* ---- verdict, predictions, bottom line (ENGINE.md sections 17.2, 17.4, 17.5) ---- */
export const VERDICT_LABELS = {
  go: "Go",
  conditional_go: "Conditional go",
  limited_release: "Limited release",
  no_go: "No-go",
} as const;
export const CONDITION_KINDS = ["human_validation", "product", "compliance", "marketing"] as const;
export const CONFIDENCE_WORDS = ["High", "Moderate", "Low"] as const;

const ConditionSchema = z.object({
  text: z.string().min(1).max(300),
  kind: z.enum(CONDITION_KINDS),
  owner: z.string().max(60).nullable(),
  evidenceRefs: z.array(z.string().max(12)).max(8),
});
export const VerdictSchema = z.object({
  value: VerdictValueEnum,
  label: z.enum(["Go", "Conditional go", "Limited release", "No-go"]),
  ruleValue: VerdictValueEnum,
  ceilingApplied: z.boolean(),
  override: z
    .object({ from: VerdictValueEnum, to: VerdictValueEnum, reason: z.string().max(400) })
    .nullable(),
  evaluatedLetter: VariantLetterEnum,
  evidenceGrade: EvidenceGradeEnum,
  conditions: z.array(ConditionSchema).max(8),
  evidenceTable: z
    .array(
      z.object({
        metric: z.string().max(40),
        letter: VariantLetterEnum,
        median: z.number().nullable(),
        p10: z.number().nullable(),
        p90: z.number().nullable(),
        threshold: z.number(),
        passes: z.boolean(),
      }),
    )
    .min(2),
  whatWouldChangeOurMind: z.array(z.string().min(1).max(200)).min(2).max(4),
});
export type Verdict = z.infer<typeof VerdictSchema>;

export const PredictionSchema = z.object({
  metric: ScalarMetricKeyEnum,
  label: z.string().max(80),
  letter: VariantLetterEnum,
  median: z.number().nullable(),
  p10: z.number().nullable(),
  p90: z.number().nullable(),
  n: z.int().min(0),
  unit: z.enum(CHART_UNITS),
  confidence: UnitSchema,
  confidenceWord: z.enum(CONFIDENCE_WORDS),
  basis: z.string().max(200),
  evidenceGrade: EvidenceGradeEnum,
});
export type Prediction = z.infer<typeof PredictionSchema>;

export const BottomLineSchema = z.object({
  text: z.string().min(1).max(200),
  confidence: UnitSchema,
});
export type BottomLine = z.infer<typeof BottomLineSchema>;

/* ---- report sections (ENGINE.md section 17.3) ---- */
export const SECTION_STATUSES = ["pending", "writing", "ok", "failed"] as const;
export const SectionIdSchema = z.string().regex(/^[a-z][a-z0-9-]{1,39}$/);
export const PostRefSchema = z.object({
  ref: z.string().max(12),
  postId: z.uuid(),
  quote: z.string().max(300).nullable(),
});
export type PostRef = z.infer<typeof PostRefSchema>;
export const RecommendationSchema = z.object({
  rank: z.int().min(1),
  text: z.string().min(1).max(400),
  expectedEffect: z.string().max(200),
  confidence: UnitSchema,
  basisSectionId: z.string().max(40),
});
export type Recommendation = z.infer<typeof RecommendationSchema>;
export const ReportRiskSchema = RiskAssessmentSchema.extend({
  title: z.string().min(1).max(80),
  description: z.string().max(400),
  letter: VariantLetterEnum,
});
export type ReportRisk = z.infer<typeof ReportRiskSchema>;
export const ComplianceConditionSchema = z.object({
  text: z.string().min(1).max(300),
  open: z.boolean(),
});
export type ComplianceCondition = z.infer<typeof ComplianceConditionSchema>;

export const ReportSectionSchema = z.object({
  id: SectionIdSchema,
  title: z.string().min(1).max(80),
  status: z.enum(SECTION_STATUSES),
  attempts: z.int().min(0),
  bodyMd: z.string().max(6000),
  charts: z.array(ChartSpecSchema).max(3),
  evidence: z.array(PostRefSchema).max(12),
  risks: z.array(ReportRiskSchema).max(10).optional(),
  recommendations: z.array(RecommendationSchema).max(10).optional(),
  complianceConditions: z.array(ComplianceConditionSchema).max(10).optional(),
  verdict: VerdictSchema.optional(),
  error: ErrorInfoSchema.optional(),
});
export type ReportSection = z.infer<typeof ReportSectionSchema>;

export const ReportSectionDraftLLMSchema = z.object({
  bodyMd: z.string().describe("GitHub-flavoured Markdown, no HTML, cite posts as [[P12]]"),
  charts: z.array(ChartSpecLLMSchema),
  evidence: z.array(z.object({ ref: z.string(), quote: z.string().nullable() })),
  risks: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      letter: VariantLetterEnum,
      probability: z.enum(RISK_PROBABILITIES),
      probabilityValue: z.number().describe("0 to 1"),
      impact: z.enum(RISK_IMPACTS),
      proximity: z.enum(RISK_PROXIMITIES),
      recoverability: z.enum(RISK_RECOVERABILITY),
      leadingIndicator: z.string(),
      mitigation: z.string(),
    }),
  ),
  recommendations: z.array(
    z.object({
      text: z.string(),
      expectedEffect: z.string(),
      confidence: z.number(),
      basisSectionId: z.string(),
    }),
  ),
  complianceConditions: z.array(z.object({ text: z.string(), open: z.boolean() })),
});
export type ReportSectionDraftLLM = z.infer<typeof ReportSectionDraftLLMSchema>;

export interface ReportSectionContext {
  readonly id: string;
  readonly title: string;
  readonly attempts: number;
  /** Pack post refs (P1...) to post ids. */
  readonly postRefs: ReadonlyMap<string, string>;
  readonly charts: ChartContext;
}
export interface NormalizedReportSection {
  readonly section: ReportSection;
  readonly droppedCharts: readonly DroppedChart[];
}

/** Risk label from its value (low < 0.25 <= medium <= 0.6 < high). */
export const probabilityLabel = (value: number): (typeof RISK_PROBABILITIES)[number] =>
  value < 0.25 ? "low" : value <= 0.6 ? "medium" : "high";

const HTML_TAG = /<\/?[a-z][^>]*>/gi;

/**
 * Removes HTML tags until none is left, so fragments such as `<<b>script>` cannot re-form a tag.
 * This is not a sanitiser: the renderer still shows Markdown without raw HTML (ARCHITECTURE.md
 * section 10.1, XSS).
 */
function stripHtml(markdown: string): string {
  let previous = "";
  let text = markdown;
  while (text !== previous) {
    previous = text;
    text = text.replace(HTML_TAG, "");
  }
  return text;
}

export function normalizeReportSection(
  raw: ReportSectionDraftLLM,
  ctx: ReportSectionContext,
): NormalizedReportSection {
  const { charts, dropped } = normalizeCharts(raw.charts, ctx.charts);
  const risks = normalizeRisks(raw.risks);
  const recommendations = normalizeRecommendations(raw.recommendations);
  const complianceConditions = raw.complianceConditions
    .filter((c) => cleanText(c.text) !== "")
    .slice(0, 10)
    .map((c) => ({ text: truncate(cleanText(c.text), 300), open: c.open }));
  const section: ReportSection = {
    id: ctx.id,
    title: truncate(cleanText(ctx.title), 80),
    status: "ok",
    attempts: ctx.attempts,
    bodyMd: truncate(cleanMarkdown(stripHtml(raw.bodyMd)), 6000),
    charts,
    evidence: normalizeEvidence(raw.evidence, ctx.postRefs),
    ...(risks.length > 0 ? { risks } : {}),
    ...(recommendations.length > 0 ? { recommendations } : {}),
    ...(complianceConditions.length > 0 ? { complianceConditions } : {}),
  };
  return { section: ReportSectionSchema.parse(section), droppedCharts: dropped };
}

type SectionPart<K extends keyof ReportSectionDraftLLM> = ReportSectionDraftLLM[K];

/** Evidence refs must exist in the pack; quotes are checked against post text later, in `assemble`. */
function normalizeEvidence(
  raw: SectionPart<"evidence">,
  postRefs: ReadonlyMap<string, string>,
): ReportSection["evidence"] {
  const refs = raw.flatMap((e) => {
    const ref = e.ref.trim().toUpperCase();
    const postId = postRefs.get(ref);
    const quote = e.quote === null ? null : truncate(cleanText(e.quote), 300) || null;
    return postId ? [{ ref, postId, quote }] : [];
  });
  return uniqueBy(refs, (e) => `${e.ref}:${e.quote ?? ""}`).slice(0, 12);
}

/** Labels are re-derived from probabilityValue so the label and the number never disagree. */
function normalizeRisks(raw: SectionPart<"risks">): NonNullable<ReportSection["risks"]> {
  return raw.slice(0, 10).map((r) => {
    const probabilityValue = clamp01(r.probabilityValue);
    return {
      title: truncate(cleanText(r.title), 80) || "Risk",
      description: truncate(cleanText(r.description), 400),
      letter: r.letter,
      probability: probabilityLabel(probabilityValue),
      probabilityValue,
      impact: r.impact,
      proximity: r.proximity,
      proximityDays: PROXIMITY_DAYS[r.proximity],
      recoverability: r.recoverability,
      leadingIndicator: truncate(cleanText(r.leadingIndicator), 120),
      mitigation: truncate(cleanText(r.mitigation), 160),
    };
  });
}

/** Empty recommendations are dropped and the rest renumbered 1..n. */
function normalizeRecommendations(
  raw: SectionPart<"recommendations">,
): NonNullable<ReportSection["recommendations"]> {
  return raw
    .filter((r) => cleanText(r.text) !== "")
    .slice(0, 10)
    .map((r, i) => ({
      rank: i + 1,
      text: truncate(cleanText(r.text), 400),
      expectedEffect: truncate(cleanText(r.expectedEffect), 200),
      confidence: clamp01(r.confidence),
      basisSectionId: truncate(cleanText(r.basisSectionId), 40),
    }));
}

/* ---- summary-and-predictions (ENGINE.md section 17.2) ---- */
export const ReportSummaryLLMSchema = z.object({
  title: z.string().describe("finding-style title, at most 120 characters"),
  executiveSummaryMd: z.string(),
  bottomLine: z.object({ text: z.string(), confidence: z.number() }).nullable(),
  predictions: z.array(
    z.object({ metric: z.string(), letter: z.string(), label: z.string(), basis: z.string() }),
  ),
  verdict: z
    .object({
      value: VerdictValueEnum,
      overrideReason: z.string().nullable(),
      conditions: z.array(
        z.object({
          text: z.string(),
          kind: z.enum(CONDITION_KINDS),
          owner: z.string().nullable(),
          evidenceRefs: z.array(z.string()),
        }),
      ),
      whatWouldChangeOurMind: z.array(z.string()),
    })
    .nullable(),
});
export type ReportSummaryLLM = z.infer<typeof ReportSummaryLLMSchema>;

export const ReportSummarySchema = z.object({
  title: z.string().min(1).max(120),
  executiveSummaryMd: z.string().max(6000),
  bottomLine: BottomLineSchema.nullable(),
  predictions: z
    .array(
      z.object({
        metric: ScalarMetricKeyEnum,
        letter: VariantLetterEnum,
        label: z.string().max(80),
        basis: z.string().max(200),
      }),
    )
    .max(8),
  verdict: z
    .object({
      value: VerdictValueEnum,
      overrideReason: z.string().max(400).nullable(),
      conditions: z.array(ConditionSchema).max(8),
      whatWouldChangeOurMind: z.array(z.string().min(1).max(200)).max(4),
    })
    .nullable(),
});
export type ReportSummary = z.infer<typeof ReportSummarySchema>;
export interface ReportSummaryContext {
  readonly letters: readonly VariantLetter[];
  readonly hasVerdict: boolean;
  readonly fallbackTitle: string;
}

const isMetric = (value: string): value is ScalarMetricKey =>
  (SCALAR_METRIC_KEYS as readonly string[]).includes(value);

/** Predictions name a known scalar metric and a present variant letter; numbers come from the pack. */
function normalizePredictions(
  raw: ReportSummaryLLM["predictions"],
  letters: readonly VariantLetter[],
): ReportSummary["predictions"] {
  const valid = raw.flatMap((p) => {
    const letter = p.letter.trim().toUpperCase() as VariantLetter;
    if (!isMetric(p.metric) || !letters.includes(letter)) return [];
    const label = truncate(cleanText(p.label), 80);
    return [{ metric: p.metric, letter, label, basis: truncate(cleanText(p.basis), 200) }];
  });
  return uniqueBy(valid, (p) => `${p.metric}:${p.letter}`).slice(0, 8);
}

function normalizeVerdictDraft(
  raw: NonNullable<ReportSummaryLLM["verdict"]>,
): NonNullable<ReportSummary["verdict"]> {
  const reason = raw.overrideReason === null ? null : truncate(cleanText(raw.overrideReason), 400);
  const conditions = raw.conditions
    .filter((c) => cleanText(c.text) !== "")
    .slice(0, 8)
    .map((c) => ({
      text: truncate(cleanText(c.text), 300),
      kind: c.kind,
      owner: c.owner === null ? null : truncate(cleanText(c.owner), 60) || null,
      evidenceRefs: textList(c.evidenceRefs, 8, 12),
    }));
  const changeMind = textList(raw.whatWouldChangeOurMind, 4, 200);
  return {
    value: raw.value,
    overrideReason: reason,
    conditions,
    whatWouldChangeOurMind: changeMind,
  };
}

/** Non-verdict templates always get a bottom line (the first summary sentence when the model gave none). */
function normalizeBottomLine(raw: ReportSummaryLLM["bottomLine"], summary: string): BottomLine {
  if (raw && cleanText(raw.text) !== "") {
    return { text: truncate(cleanText(raw.text), 200), confidence: clamp01(raw.confidence) };
  }
  const first = truncate(cleanText(summary).split(/(?<=[.!?])\s/)[0] ?? "", 200);
  return { text: first || "See the executive summary.", confidence: 0.5 };
}

export function normalizeReportSummary(
  raw: ReportSummaryLLM,
  ctx: ReportSummaryContext,
): ReportSummary {
  const summary = truncate(cleanMarkdown(stripHtml(raw.executiveSummaryMd)), 6000);
  const title = truncate(cleanText(raw.title), 120) || truncate(cleanText(ctx.fallbackTitle), 120);
  return ReportSummarySchema.parse({
    title,
    executiveSummaryMd: summary,
    bottomLine: ctx.hasVerdict ? null : normalizeBottomLine(raw.bottomLine, summary),
    predictions: normalizePredictions(raw.predictions, ctx.letters),
    verdict: ctx.hasVerdict && raw.verdict ? normalizeVerdictDraft(raw.verdict) : null,
  });
}

/* ---- audit panel (ENGINE.md section 17.8) ---- */
const count = z.int().min(0);
export const ReportAuditSchema = z.object({
  evidence: z.object({
    posts: count,
    rounds: count,
    replicas: count,
    narratives: count,
    interviews: count,
    eligibleQuotes: count,
    hash: z.string(),
  }),
  models: z.object({ writer: z.string(), analyst: z.string() }),
  promptVersions: z.record(z.string(), z.string()),
  seeds: z.array(z.object({ letter: VariantLetterEnum, baseSeed: z.int() })),
  sections: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      status: z.enum(SECTION_STATUSES),
      attempts: count,
      ms: z.number().min(0),
      costUsd: UsdSchema,
      quotesKept: count,
      quotesDropped: count,
      chartsKept: count,
      chartsDropped: count,
    }),
  ),
  citations: z.object({
    kept: count,
    dropped: count,
    droppedRefs: z.array(z.object({ sectionId: z.string(), ref: z.string(), reason: z.string() })),
  }),
  charts: z.object({
    kept: count,
    dropped: z.array(z.object({ sectionId: z.string(), chartId: z.string(), reason: z.string() })),
  }),
  verdict: z
    .object({
      rule: VerdictValueEnum,
      final: VerdictValueEnum,
      ceilingApplied: z.boolean(),
      override: z.string().nullable(),
      /** A writer move that was uncited or more than one step was refused (ENGINE section 17.5). */
      clamped: z.boolean().default(false),
    })
    .nullable(),
  numericOnly: z.array(
    z.object({
      metric: z.string(),
      letter: VariantLetterEnum,
      full: z.number(),
      numericOnly: z.number(),
    }),
  ),
  timing: z.object({
    startedAt: IsoDateTimeSchema,
    completedAt: IsoDateTimeSchema,
    elapsedMs: z.number().min(0),
  }),
  cost: z.object({ reportUsd: UsdSchema, simulationUsd: UsdSchema, totalUsd: UsdSchema }),
  isMock: z.boolean(),
});
export type ReportAudit = z.infer<typeof ReportAuditSchema>;
