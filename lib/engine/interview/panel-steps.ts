import type { PanelMockAgent } from "@/lib/ai/mock";
import { answerIds, buildPanelAnswerPrompt, PROMPT_VERSION as ANSWER_VERSION, type PanelPlan } from "@/lib/ai/prompts/panel-answer";
import { buildPanelMapPrompt, PROMPT_VERSION as MAP_VERSION } from "@/lib/ai/prompts/panel-map";
import type { CallRef } from "@/lib/ai/types";
import type { InterviewRecord } from "@/lib/db/repositories";
import {
  normalizePanelAnswers, normalizePanelMapping, PanelAnswersLLMSchema, PanelAnswersSchema, PanelMappingLLMSchema, PanelMappingSchema,
  type MappedQuestion, type PanelAnswerRecord, type PanelMapping, type PanelQuestion, type PanelResults, type PanelSelection,
} from "@/lib/engine/schemas";
import { InternalError, ValidationError } from "@/lib/utils/errors";

import { callSettings, stepNames } from "../calls";
import { ACTIVATION } from "../constants";
import { stepResult, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import { mean } from "../math";
import { createRng, streamKey } from "../random";
import { chunk } from "../rounds/activation";
import { loadRunScope, type RunScope } from "../runs/scope";
import { interviewBlockC, loadInterviewSubject, type InterviewSubject } from "./context";
import { computeGaborGranger } from "./gabor-granger";
import { maxdiffDesign, scoreMaxDiff } from "./maxdiff";
import { questionStats } from "./panel";
import { computePsm } from "./psm";

const panelKey = (s: RunScope, ordinal: number, ...parts: readonly (string | number)[]): string => streamKey(s.run.seed, "panel", ordinal, ...parts);
/** Lane A note 6: panel_answer and panel_map draw the mock values from one key per panel. */
const valueSeedKey = (s: RunScope, ordinal: number): string => `pws:${s.run.seed}:mock:panel_values:${ordinal}`;

/** Facade: the seed ordinal a new panel of this replica gets (DATA_MODEL §4.20), stored as interviews.seed_ordinal at creation. */
export const nextPanelOrdinal = (ctx: EngineContext, runId: string): Promise<number> => ctx.repos.interviews.nextPanelOrdinal(runId);

/** The ordinal fixed at creation (T2.11: never derived from id order, so later panels cannot shift a panel's draws). */
function storedOrdinal(interview: InterviewRecord): number {
  if (interview.seedOrdinal === null) throw new InternalError(`Panel ${interview.id} has no seed ordinal`);
  return interview.seedOrdinal;
}

/** Facade (ENGINE §18.3 step 1): seeded selection (D26 `…:select`); named actors only when listed. */
export async function resolvePanelAgents(ctx: EngineContext, input: { readonly runId: string; readonly selection: PanelSelection; readonly ordinal?: number }): Promise<string[]> {
  const scope = await loadRunScope(ctx, input.runId);
  const rng = createRng(panelKey(scope, input.ordinal ?? (await nextPanelOrdinal(ctx, input.runId)), "select"));
  const population = scope.agents.filter((a) => a.actorRole === null);
  const sel = input.selection;
  if (sel.kind === "agents") {
    const outside = sel.agentIds.filter((id) => !scope.agentById.has(id));
    if (outside.length > 0) throw new ValidationError("Some agents are not in this run's world", { reason: "agents_outside_world", agentIds: outside });
    return scope.agents.filter((a) => sel.agentIds.includes(a.id)).map((a) => a.id);
  }
  const segments = [...new Set(population.map((a) => a.segmentId ?? "none"))].sort();
  const picked = sel.kind === "all" ? population : sel.kind === "random" ? rng.shuffle(population).slice(0, sel.count)
    : segments.flatMap((seg) => rng.shuffle(population.filter((a) => (a.segmentId ?? "none") === seg)).slice(0, sel.perSegment));
  return picked.toSorted((a, b) => a.index - b.index).map((a) => a.id);
}

export async function panelBatches(ctx: EngineContext, interviewId: string): Promise<number> {
  return Math.ceil(must(await ctx.repos.interviews.findById(interviewId), "Interview").agentIds.length / ACTIVATION.batchSize);
}

const isMaxDiff = (q: PanelQuestion): boolean => q.type === "choice" && q.choiceMode === "best_worst";

function planFor(scope: RunScope, ordinal: number, agentIndex: number, questions: readonly PanelQuestion[]): PanelPlan {
  return {
    ggOrder: Object.fromEntries(questions.filter((q) => q.type === "price_gg").map((q) => [q.id, createRng(panelKey(scope, ordinal, "order", agentIndex)).shuffle(q.prices ?? [])])),
    maxdiffSets: Object.fromEntries(questions.filter(isMaxDiff).map((q) => [q.id, maxdiffDesign(q.options?.length ?? 0, createRng(panelKey(scope, ordinal, "maxdiff", agentIndex)))])),
  };
}

/** What the mock knows about an agent: its numbers and option affinities (brand affinity by option text; per MaxDiff set). */
function mockAgent(s: InterviewSubject, questions: readonly PanelQuestion[], plan: PanelPlan): PanelMockAgent {
  const affinity = (option: string): number => Object.entries(s.agent.attributes.brandAffinity).find(([k]) => option.toLowerCase().includes(k.replace(/-/g, " ")))?.[1] ?? 0;
  const single = questions.filter((q) => q.type === "choice" && !isMaxDiff(q)).map((q) => [q.id, (q.options ?? []).map(affinity)] as const);
  const sets = questions.filter(isMaxDiff).flatMap((q) => (plan.maxdiffSets[q.id] ?? []).map((set, k) => [`${q.id}#${k + 1}`, set.map((i, pos) => affinity(q.options?.[i] ?? "") + pos / 100)] as const));
  return { ref: `A${s.agent.index}`, priceSensitivity: s.agent.attributes.priceSensitivity, intent: s.state.intent, sentiment: s.state.sentiment, affinities: Object.fromEntries([...single, ...sets]) };
}

const basePrice = (scope: RunScope, questions: readonly PanelQuestion[]): number => {
  const price = scope.run.worldVars.price;
  const ladder = questions.find((q) => q.type === "price_gg")?.prices ?? [];
  return typeof price === "number" ? price : (ladder[Math.floor(ladder.length / 2)] ?? 100);
};

type Answered = { readonly subject: InterviewSubject; readonly plan: PanelPlan; readonly agent: PanelMockAgent; readonly texts: ReadonlyMap<string, string> };
type BatchInput = { readonly questions: readonly PanelQuestion[]; readonly scope: RunScope; readonly ordinal: number; readonly batch: number; readonly ref: CallRef };

async function answerAgent(ctx: EngineContext, subject: InterviewSubject, input: BatchInput): Promise<Answered> {
  const plan = planFor(input.scope, input.ordinal, subject.agent.index, input.questions);
  const ids = answerIds(input.questions, plan);
  const agent = mockAgent(subject, input.questions, plan);
  const prompt = buildPanelAnswerPrompt({ blockA: subject.blocks[0], blockB: subject.blocks[1], blockC: interviewBlockC(subject), questions: input.questions, plan, mock: { agent, basePrice: basePrice(input.scope, input.questions), valueSeedKey: valueSeedKey(input.scope, input.ordinal) } });
  const { value } = await ctx.ai.structured({
    ...callSettings(ctx.env, "panel_answer"), signal: ctx.signal, purpose: "panel_answer", promptVersion: ANSWER_VERSION, llmSchema: PanelAnswersLLMSchema, schema: PanelAnswersSchema,
    normalize: (raw) => normalizePanelAnswers(raw, { questionIds: ids }), fallback: () => ({ answers: [] }), instructions: prompt.instructions, prompt: prompt.prompt,
    ref: input.ref, stepId: stepNames.panelBatch(input.batch), mockContext: prompt.mock, mockSeedKey: streamKey(input.scope.run.seed, "mock", "panel_answer", input.ordinal, subject.agent.index),
  });
  return { subject, plan, agent, texts: new Map(value.answers.map((a) => [a.questionId, a.text])) };
}

/** Phase 1's MappedQuestion list: one per question, one per MaxDiff set (`q#k`, four options, best/worst). */
function mappedQuestions(questions: readonly PanelQuestion[], plan: PanelPlan): MappedQuestion[] {
  return questions.flatMap((q): MappedQuestion[] => (isMaxDiff(q)
    ? (plan.maxdiffSets[q.id] ?? []).map((_, k) => ({ id: `${q.id}#${k + 1}`, type: "choice", optionCount: 4, choiceMode: "best_worst" }))
    : [{ id: q.id, type: q.type, ...(q.scale ? { scale: { min: q.scale.min, max: q.scale.max } } : {}), ...(q.options ? { optionCount: q.options.length } : {}), choiceMode: q.choiceMode }]));
}

async function mapBatch(ctx: EngineContext, answered: readonly Answered[], input: BatchInput): Promise<PanelMapping> {
  const plan = answered[0]?.plan ?? { ggOrder: {}, maxdiffSets: {} };
  const answers = answered.flatMap((a) => answerIds(input.questions, a.plan).map((id) => ({ agentRef: a.agent.ref, answerId: id, text: a.texts.get(id) ?? "" })));
  const prompt = buildPanelMapPrompt({ questions: input.questions, answers, plan, mock: { agents: answered.map((a) => a.agent), basePrice: basePrice(input.scope, input.questions), valueSeedKey: valueSeedKey(input.scope, input.ordinal) } });
  const { value } = await ctx.ai.structured({
    ...callSettings(ctx.env, "panel_map"), signal: ctx.signal, purpose: "panel_map", promptVersion: MAP_VERSION, llmSchema: PanelMappingLLMSchema, schema: PanelMappingSchema,
    normalize: (raw) => normalizePanelMapping(raw, { agentRefs: answered.map((a) => a.agent.ref), questions: mappedQuestions(input.questions, plan) }), fallback: () => ({ mappings: [] }),
    instructions: prompt.instructions, prompt: prompt.prompt, ref: input.ref, stepId: stepNames.panelBatch(input.batch), mockContext: prompt.mock, mockSeedKey: panelKey(input.scope, input.ordinal, "mock-map", input.batch),
  });
  return value;
}

type Mapping = PanelMapping["mappings"][number];

/** PSM order violations and incomplete Gabor-Granger ladders / MaxDiff sets are flagged, never repaired. */
function valuesFor(q: PanelQuestion, a: Answered, rows: readonly (Mapping | undefined)[]): Pick<PanelAnswerRecord, "value" | "values" | "flags"> {
  if (q.type === "price_psm") {
    const v = rows[0]?.values ?? null;
    const ordered = v !== null && v.every((x, i) => i === 0 || x >= (v[i - 1] ?? 0));
    return { value: null, values: v, flags: v === null ? ["unmapped"] : ordered ? [] : ["psm_order_violation"] };
  }
  if (q.type === "price_gg") {
    const byPrice = new Map(answerIds([q], a.plan).map((id, i) => [Number(id.split("@")[1]), rows[i]?.value ?? null]));
    const ratings = (q.prices ?? []).map((p) => byPrice.get(p) ?? null);
    return ratings.every((r) => r !== null) ? { value: null, values: ratings.filter((r): r is number => r !== null), flags: [] } : { value: null, values: null, flags: ["unmapped"] };
  }
  if (isMaxDiff(q)) {
    const sets = a.plan.maxdiffSets[q.id] ?? [];
    const pairs = rows.map((r, k) => (r?.values?.length === 2 && r.values[0] !== r.values[1] ? r.values.map((pos) => sets[k]?.[pos] ?? -1) : null));
    return pairs.every((p) => p !== null && p.every((i) => i >= 0)) ? { value: null, values: pairs.flatMap((p) => p ?? []), flags: [] } : { value: null, values: null, flags: ["unmapped"] };
  }
  const value = q.type === "open" ? null : (rows[0]?.value ?? null);
  return { value, values: null, flags: q.type !== "open" && value === null ? ["unmapped"] : [] };
}

function recordFor(a: Answered, q: PanelQuestion, mappings: readonly Mapping[]): PanelAnswerRecord {
  const ids = answerIds([q], a.plan);
  const rows = ids.map((id) => mappings.find((m) => m.agentRef === a.agent.ref && m.questionId === id));
  return {
    agentId: a.subject.agent.id, agentIndex: a.subject.agent.index, segmentId: a.subject.agent.segmentId, questionId: q.id, text: ids.map((id) => a.texts.get(id) ?? "").join(" ").trim().slice(0, 1200),
    label: (rows[0]?.label ?? "").slice(0, 80), mapConfidence: mean(rows.flatMap((r) => (r ? [r.confidence] : []))) ?? 0, ...valuesFor(q, a, rows),
  };
}

const progress = (done: number, total: number, at: Date) => ({ phase: "answers", done, total, updatedAt: at.toISOString(), message: `${done} of ${total} agents answered` });

/** Step batch-NN (ENGINE §18.3 step 2): ≤ 20 agents answer, then one mapping call; agents with every answer stored are skipped (R29). */
export const panelBatchStep: EngineStep<{ interviewId: string; batch: number }, { answered: number; skipped: number }> = async (ctx, { interviewId, batch }) => {
  const interview = must(await ctx.repos.interviews.findById(interviewId), "Interview");
  const panel = must(interview.panel, "Panel definition");
  const scope = await loadRunScope(ctx, must(interview.runId, "Interview run"));
  const input: BatchInput = { questions: panel.questions, scope, ordinal: storedOrdinal(interview), batch, ref: { scenarioId: interview.scenarioId, refType: "interview", refId: interview.id, interviewId: interview.id } };
  const ids = chunk(interview.agentIds.toSorted((a, b) => (scope.agentById.get(a)?.index ?? 0) - (scope.agentById.get(b)?.index ?? 0)), ACTIVATION.batchSize)[batch - 1] ?? [];
  const complete = new Set(interview.agentIds.filter((id) => interview.answers.filter((r) => r.agentId === id).length >= panel.questions.length));
  const todo = ids.filter((id) => !complete.has(id));
  if (interview.status === "queued") await ctx.repos.interviews.transition(interviewId, "running");
  const subjects = await Promise.all(todo.map((agentId) => loadInterviewSubject(ctx, { runId: scope.run.id, agentId }, scope)));
  const answered = await Promise.all(subjects.map((subject) => answerAgent(ctx, subject, input)));
  const mapping = answered.length === 0 ? { mappings: [] } : await mapBatch(ctx, answered, input);
  const records = answered.flatMap((a) => panel.questions.map((q) => recordFor(a, q, mapping.mappings)));
  const merged = [...interview.answers.filter((r) => !todo.includes(r.agentId)), ...records];
  await ctx.repos.interviews.update(interviewId, { answers: merged, progress: progress(complete.size + todo.length, interview.agentIds.length, ctx.clock.now()) });
  return stepResult({ answered: todo.length, skipped: ids.length - todo.length }, [], { phase: "answers", done: batch, total: Math.ceil(interview.agentIds.length / ACTIVATION.batchSize) });
};

function analyses(scope: RunScope, ordinal: number, questions: readonly PanelQuestion[], records: readonly PanelAnswerRecord[]): { results: Omit<PanelResults, "questions" | "excluded">; ggExcluded: Record<string, number> } {
  const of = (id: string | undefined): PanelAnswerRecord[] => records.filter((r) => r.questionId === id);
  const psmQ = questions.find((q) => q.type === "price_psm");
  const ggQ = questions.find((q) => q.type === "price_gg");
  const mdQ = questions.find(isMaxDiff);
  const psmRows = of(psmQ?.id).flatMap((r) => (r.values?.length === 4 ? [{ agentIndex: r.agentIndex, segmentId: r.segmentId, tooCheap: r.values[0] ?? 0, bargain: r.values[1] ?? 0, gettingExpensive: r.values[2] ?? 0, tooExpensive: r.values[3] ?? 0 }] : []));
  const gg = ggQ ? computeGaborGranger({ ladder: ggQ.prices ?? [], respondents: of(ggQ.id).map((r) => ({ agentIndex: r.agentIndex, segmentId: r.segmentId, ratings: r.values ?? (ggQ.prices ?? []).map(() => null) })) }) : null;
  const md = mdQ ? scoreMaxDiff({ items: mdQ.options ?? [], answers: of(mdQ.id).map((r) => {
    const sets = maxdiffDesign(mdQ.options?.length ?? 0, createRng(panelKey(scope, ordinal, "maxdiff", r.agentIndex)));
    return { segmentId: r.segmentId, sets, best: sets.map((_, s) => r.values?.[2 * s] ?? null), worst: sets.map((_, s) => r.values?.[2 * s + 1] ?? null) };
  }) }) : null;
  return {
    results: { ...(psmQ ? { psm: computePsm({ respondents: psmRows, rng: createRng(panelKey(scope, ordinal, "bootstrap", psmQ.id)) }) } : {}), ...(gg ? { gaborGranger: gg.result } : {}), ...(md ? { maxdiff: md } : {}) },
    ggExcluded: ggQ && gg ? { [ggQ.id]: gg.excluded } : {},
  };
}

/** Step aggregate (ENGINE §18.3 step 4–§18.6): per-question stats, PSM, Gabor-Granger and MaxDiff on the first question of each kind (D39). */
export const panelAggregateStep: EngineStep<{ interviewId: string }, { questions: number; respondents: number }> = async (ctx, { interviewId }) => {
  const interview = must(await ctx.repos.interviews.findById(interviewId), "Interview");
  // A retried aggregate whose first commit landed (review I2): the results are stored, completed stays completed.
  if (interview.status === "completed") return stepResult({ questions: interview.panel?.questions.length ?? 0, respondents: new Set(interview.answers.map((r) => r.agentId)).size }, [], { phase: "aggregate", done: 1, total: 1 });
  const panel = must(interview.panel, "Panel definition");
  const scope = await loadRunScope(ctx, must(interview.runId, "Interview run"));
  const records = interview.answers;
  const extra = analyses(scope, storedOrdinal(interview), panel.questions, records);
  const flagged = (id: string): number => records.filter((r) => r.questionId === id && (r.flags.includes("unmapped") || r.flags.includes("psm_order_violation"))).length;
  const results: PanelResults = {
    questions: Object.fromEntries(panel.questions.map((q) => [q.id, questionStats(q, records.filter((r) => r.questionId === q.id))])),
    excluded: Object.fromEntries(panel.questions.map((q) => [q.id, extra.ggExcluded[q.id] ?? flagged(q.id)])), ...extra.results,
  };
  const cost = await ctx.repos.llmCalls.sumByRef({ refType: "interview", refId: interviewId });
  await ctx.repos.transaction(async (tx) => {
    await tx.interviews.update(interviewId, { results, costUsd: cost.costUsd, progress: progress(interview.agentIds.length, interview.agentIds.length, ctx.clock.now()) });
    await tx.interviews.transition(interviewId, "completed");
  });
  return stepResult({ questions: panel.questions.length, respondents: new Set(records.map((r) => r.agentId)).size }, [], { phase: "aggregate", done: 1, total: 1 });
};

/**
 * onFailure of run-panel: failed with ErrorInfo and the cost spent so far (the ledger); recorded answers stay so a retry
 * skips them (R29). The driver writes the `error` event.
 */
export async function failPanel(ctx: EngineContext, input: { readonly interviewId: string; readonly error: { readonly code: string; readonly message: string } }): Promise<void> {
  const interview: InterviewRecord | null = await ctx.repos.interviews.findById(input.interviewId);
  if (!interview || interview.status === "completed" || interview.status === "failed") return;
  const error = { code: input.error.code, message: input.error.message, at: ctx.clock.now().toISOString() };
  const spent = await ctx.repos.llmCalls.sumByRef({ refType: "interview", refId: interview.id });
  await ctx.repos.transaction(async (tx) => {
    await tx.interviews.update(interview.id, { costUsd: spent.costUsd });
    if (interview.status === "running") await tx.interviews.transition(interview.id, "failed", { error });
    else {
      await tx.interviews.update(interview.id, { status: "failed", error });
      await tx.jobEvents.appendStatus({ scenarioId: interview.scenarioId, refType: "interview", refId: interview.id, from: interview.status, to: "failed" });
    }
  });
}
