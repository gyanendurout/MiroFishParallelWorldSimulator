import { z } from "zod";

import { IsoDateTimeSchema, SlugSchema } from "./common";
import { PanelQuestionTypeEnum, type PanelQuestionType } from "./enums";
import { clamp01, cleanText, truncate, truncateWords, uniqueBy } from "./normalize";

/* ---- panel definition (ENGINE.md section 18.2) ---- */
const isStrictlyAscending = (values: readonly number[]): boolean =>
  values.slice(1).every((value, i) => value > (values[i] ?? Number.POSITIVE_INFINITY));

/** Cross-field rules: scale min below max, choice questions with options, a rising price ladder. */
export const PanelQuestionSchema = z
  .object({
    id: SlugSchema,
    block: z.string().max(40).optional(),
    type: PanelQuestionTypeEnum,
    text: z.string().min(5).max(400),
    scale: z
      .object({ min: z.int(), max: z.int(), anchors: z.array(z.string().max(80)).min(2) })
      .optional(),
    options: z.array(z.string().min(1).max(80)).min(2).max(8).optional(),
    choiceMode: z.enum(["single", "best_worst"]).default("single"),
    prices: z.array(z.number().positive()).min(3).max(8).optional(),
    productLabel: z.string().max(80).optional(),
  })
  .superRefine((question, ctx) => {
    if (question.scale && question.scale.min >= question.scale.max) {
      ctx.addIssue({
        code: "custom",
        path: ["scale"],
        message: "scale.min must be below scale.max",
      });
    }
    if (question.type === "choice" && question.options === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "a choice question needs options",
      });
    }
    if (question.prices && !isStrictlyAscending(question.prices)) {
      ctx.addIssue({ code: "custom", path: ["prices"], message: "prices must strictly ascend" });
    }
  });
export type PanelQuestion = z.infer<typeof PanelQuestionSchema>;

export const PanelSelectionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("quota"), perSegment: z.int().min(1).max(300) }),
  z.object({ kind: z.literal("random"), count: z.int().min(1).max(300) }),
  z.object({ kind: z.literal("agents"), agentIds: z.array(z.uuid()).min(1).max(300) }),
]);
export type PanelSelection = z.infer<typeof PanelSelectionSchema>;

export const PanelDefinitionSchema = z.object({
  selection: PanelSelectionSchema,
  questions: z.array(PanelQuestionSchema).min(1).max(20),
  runId: z.uuid(),
  replicaIndex: z.int().min(0).max(6),
});
export type PanelDefinition = z.infer<typeof PanelDefinitionSchema>;

/** `interviews.transcript` (DATA_MODEL.md section 5). */
export const ChatTurnSchema = z.object({
  id: z.string().min(1),
  role: z.enum(["user", "agent"]),
  text: z.string().max(4000),
  at: IsoDateTimeSchema,
  llmCallId: z.string().optional(),
  error: z.boolean().optional(),
});
export type ChatTurn = z.infer<typeof ChatTurnSchema>;

/* ---- panel_answer (free text first, ENGINE.md section 18.3) ---- */
export const PanelAnswersLLMSchema = z.object({
  answers: z.array(
    z.object({
      questionId: z.string(),
      text: z.string().describe("at most 120 words, in character"),
    }),
  ),
});
export const PanelAnswersSchema = z.object({
  answers: z.array(z.object({ questionId: z.string().min(1).max(60), text: z.string().max(1200) })),
});
export type PanelAnswersLLM = z.infer<typeof PanelAnswersLLMSchema>;
export type PanelAnswers = z.infer<typeof PanelAnswersSchema>;
export interface PanelAnswersContext {
  /** Question ids, including Gabor-Granger rung ids such as `q4@249`. */
  readonly questionIds: readonly string[];
}

export function normalizePanelAnswers(
  raw: PanelAnswersLLM,
  ctx: PanelAnswersContext,
): PanelAnswers {
  const known = new Set(ctx.questionIds);
  const answers = uniqueBy(
    raw.answers.filter((a) => known.has(a.questionId.trim())),
    (a) => a.questionId.trim(),
  ).map((a) => ({
    questionId: a.questionId.trim(),
    text: truncate(truncateWords(cleanText(a.text), 120), 1200),
  }));
  return PanelAnswersSchema.parse({ answers });
}

/* ---- panel_map (meaning to values, ENGINE.md section 18.3) ---- */
export const PanelMappingLLMSchema = z.object({
  mappings: z.array(
    z.object({
      agentRef: z.string(),
      questionId: z.string(),
      value: z.number().nullable(),
      values: z.array(z.number()).nullable(),
      label: z.string(),
      confidence: z.number().describe("0 to 1"),
    }),
  ),
});
export type PanelMappingLLM = z.infer<typeof PanelMappingLLMSchema>;
export const PanelMappingItemSchema = z.object({
  agentRef: z.string().min(1),
  questionId: z.string().min(1),
  value: z.number().nullable(),
  values: z.array(z.number()).nullable(),
  label: z.string().max(80),
  confidence: z.number().min(0).max(1),
  flags: z.array(z.string()),
});
export const PanelMappingSchema = z.object({ mappings: z.array(PanelMappingItemSchema) });
export type PanelMappingItem = z.infer<typeof PanelMappingItemSchema>;
export type PanelMapping = z.infer<typeof PanelMappingSchema>;

export interface MappedQuestion {
  readonly id: string;
  readonly type: PanelQuestionType;
  readonly scale?: { readonly min: number; readonly max: number };
  readonly optionCount?: number;
  readonly choiceMode?: "single" | "best_worst";
}
export interface PanelMappingContext {
  readonly agentRefs: readonly string[];
  readonly questions: readonly MappedQuestion[];
}

const inRange = (value: number, min: number, max: number): boolean => value >= min && value <= max;

/** Range check per question type; anything out of range maps to null with the `unmapped` flag. */
function validValue(
  q: MappedQuestion,
  value: number | null,
  values: readonly number[] | null,
): boolean {
  switch (q.type) {
    case "scale":
      return (
        value !== null &&
        Number.isInteger(value) &&
        inRange(value, q.scale?.min ?? 1, q.scale?.max ?? 5)
      );
    case "yesno":
      return value === 0 || value === 1;
    case "choice":
      if (q.choiceMode === "best_worst") {
        return (
          values !== null &&
          values.length === 2 &&
          values.every((v) => Number.isInteger(v) && inRange(v, 0, (q.optionCount ?? 2) - 1))
        );
      }
      return (
        value !== null && Number.isInteger(value) && inRange(value, 0, (q.optionCount ?? 2) - 1)
      );
    case "price_psm":
      return values !== null && values.length === 4 && values.every((v) => v > 0);
    case "price_gg":
      return value !== null && Number.isInteger(value) && inRange(value, 1, 5);
    case "open":
      return true;
  }
}

/** `questionId` may name a Gabor-Granger rung (`q4@249`); its definition is the base question. */
const baseQuestionId = (questionId: string): string => questionId.split("@")[0] ?? questionId;

export function normalizePanelMapping(
  raw: PanelMappingLLM,
  ctx: PanelMappingContext,
): PanelMapping {
  const agents = new Set(ctx.agentRefs);
  const questions = new Map(ctx.questions.map((q) => [q.id, q]));
  const mappings = uniqueBy(
    raw.mappings.filter(
      (m) => agents.has(m.agentRef) && questions.has(baseQuestionId(m.questionId)),
    ),
    (m) => `${m.agentRef}:${m.questionId}`,
  ).map((m) => {
    const question = questions.get(baseQuestionId(m.questionId));
    const ok = question !== undefined && validValue(question, m.value, m.values);
    return {
      agentRef: m.agentRef,
      questionId: m.questionId,
      value: ok ? m.value : null,
      values: ok ? m.values : null,
      label: truncate(cleanText(m.label), 80),
      confidence: clamp01(m.confidence),
      flags: ok ? [] : ["unmapped"],
    };
  });
  return PanelMappingSchema.parse({ mappings });
}

/* ---- stored answers and results (ENGINE.md sections 18.3-18.6) ---- */
export const PANEL_FLAGS = ["psm_order_violation", "unmapped", "inconsistent_restatement"] as const;
export const PanelAnswerRecordSchema = z.object({
  agentId: z.uuid(),
  agentIndex: z.int().min(0),
  segmentId: z.string().nullable(),
  questionId: z.string(),
  text: z.string().max(1200),
  value: z.number().nullable(),
  values: z.array(z.number()).nullable(),
  label: z.string().max(80),
  mapConfidence: z.number().min(0).max(1),
  flags: z.array(z.enum(PANEL_FLAGS)),
});
export type PanelAnswerRecord = z.infer<typeof PanelAnswerRecordSchema>;

const count = z.int().min(0);
const Distribution = z.record(z.string(), z.number().min(0).max(1));
/** n, distribution (share per value or option), mean (scales) and top-2-box (5-point scales). */
export const QuestionStatsSchema = z.object({
  n: count,
  distribution: Distribution,
  mean: z.number().nullable(),
  top2Box: z.number().nullable(),
});
export type QuestionStats = z.infer<typeof QuestionStatsSchema>;
export const QuestionResultSchema = z.object({
  overall: QuestionStatsSchema,
  bySegment: z.record(z.string(), QuestionStatsSchema),
  representatives: z.record(
    z.string(),
    z.array(z.object({ agentId: z.uuid(), text: z.string() })).max(3),
  ),
});
export type QuestionResult = z.infer<typeof QuestionResultSchema>;
const PsmPoints = {
  pmc: z.number().nullable(),
  opp: z.number().nullable(),
  ipp: z.number().nullable(),
  pme: z.number().nullable(),
};
export const PsmResultSchema = z.object({
  n: count,
  excluded: count,
  curves: z.array(
    z.object({
      price: z.number(),
      tooCheap: z.number(),
      bargain: z.number(),
      gettingExpensive: z.number(),
      tooExpensive: z.number(),
    }),
  ),
  ...PsmPoints,
  intervals: z.record(
    z.enum(["pmc", "opp", "ipp", "pme"]),
    z.object({ p10: z.number(), p90: z.number() }).nullable(),
  ),
  bySegment: z.record(z.string(), z.object({ n: count, ...PsmPoints })),
  warning: z.string().nullable(),
});
export type PsmResult = z.infer<typeof PsmResultSchema>;
export const GgResultSchema = z.object({
  n: count,
  ladder: z.array(z.number().positive()),
  demand: z.array(z.number().min(0).max(1)),
  revenue: z.array(z.number().min(0)),
  revenueMaxPrice: z.number().nullable(),
  elasticities: z.array(z.number()),
  bySegment: z.record(
    z.string(),
    z.object({ n: count, demand: z.array(z.number().min(0).max(1)) }),
  ),
});
export type GgResult = z.infer<typeof GgResultSchema>;
export const MaxDiffResultSchema = z.object({
  items: z.array(
    z.object({
      label: z.string(),
      score: z.number().min(0).max(100),
      best: count,
      worst: count,
      appearances: count,
    }),
  ),
  bySegment: z.record(
    z.string(),
    z.array(z.object({ label: z.string(), score: z.number().min(0).max(100) })),
  ),
});
export type MaxDiffResult = z.infer<typeof MaxDiffResultSchema>;
export const PanelResultsSchema = z.object({
  questions: z.record(z.string(), QuestionResultSchema),
  psm: PsmResultSchema.optional(),
  gaborGranger: GgResultSchema.optional(),
  maxdiff: MaxDiffResultSchema.optional(),
  excluded: z.record(z.string(), count),
});
export type PanelResults = z.infer<typeof PanelResultsSchema>;
