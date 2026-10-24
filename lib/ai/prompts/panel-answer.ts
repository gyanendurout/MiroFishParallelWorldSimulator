import type { PanelAnswerMock, PanelMockQuestion } from "@/lib/ai/mock";
import type { PanelQuestion } from "@/lib/engine/schemas";

import { block, escapeUntrusted, lines, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "panel-answer@1";

/** Per-agent presentation: Gabor-Granger rung order and MaxDiff sets (item indices), from D26 streams. */
export type PanelPlan = { readonly ggOrder: Readonly<Record<string, readonly number[]>>; readonly maxdiffSets: Readonly<Record<string, readonly (readonly number[])[]>> };
const isMaxDiff = (q: PanelQuestion): boolean => q.type === "choice" && q.choiceMode === "best_worst";

/** Answer ids: `q` for most questions, `q@price` per Gabor-Granger rung, `q#set` per MaxDiff set (1-based). */
export function answerIds(questions: readonly PanelQuestion[], plan: PanelPlan): string[] {
  return questions.flatMap((q) => {
    if (q.type === "price_gg") return (plan.ggOrder[q.id] ?? q.prices ?? []).map((p) => `${q.id}@${p}`);
    if (isMaxDiff(q)) return (plan.maxdiffSets[q.id] ?? []).map((_, s) => `${q.id}#${s + 1}`);
    return [q.id];
  });
}

/** The mock's question list in answer order (ENGINE §19): a rung-ordered price_gg question, one best/worst question per MaxDiff set. */
export function mockQuestions(questions: readonly PanelQuestion[], plan: PanelPlan): PanelMockQuestion[] {
  return questions.flatMap((q): PanelMockQuestion[] => {
    if (q.type === "price_gg") return [{ id: q.id, type: q.type, text: q.text, prices: [...(plan.ggOrder[q.id] ?? q.prices ?? [])] }];
    if (isMaxDiff(q)) return (plan.maxdiffSets[q.id] ?? []).map((set, s) => ({ id: `${q.id}#${s + 1}`, type: "choice", text: q.text, choiceMode: "best_worst", options: set.map((i) => q.options?.[i] ?? "?") }));
    return [{ id: q.id, type: q.type, text: q.text, choiceMode: q.choiceMode, ...(q.scale ? { scale: { min: q.scale.min, max: q.scale.max } } : {}), ...(q.options ? { options: [...q.options] } : {}) }];
  });
}

function questionLines(q: PanelQuestion, plan: PanelPlan): string[] {
  const product = q.productLabel ?? "it";
  const text = escapeUntrusted(q.text);
  if (q.type === "price_gg") return (plan.ggOrder[q.id] ?? q.prices ?? []).map((p) => `[${q.id}@${p}] At $${p}: ${text.replace("$X", `$${p}`)} (${product}; answer in words: definitely not, probably not, maybe, probably, definitely)`);
  if (isMaxDiff(q)) return (plan.maxdiffSets[q.id] ?? []).map((set, s) => `[${q.id}#${s + 1}] ${text} Options: ${set.map((i) => q.options?.[i] ?? "?").join(", ")}. Name the best and the worst.`);
  if (q.type === "price_psm") return [`[${q.id}] ${text} Give four prices for ${product} — too cheap, a bargain, getting expensive, too expensive — with a one-line reason each.`];
  const extra = q.type === "scale" && q.scale ? ` (from ${q.scale.min} "${q.scale.anchors[0] ?? ""}" to ${q.scale.max} "${q.scale.anchors.at(-1) ?? ""}")` : q.type === "choice" ? ` Options: ${(q.options ?? []).join(", ")}.` : q.type === "yesno" ? " (yes or no, and why)" : "";
  return [`[${q.id}] ${text}${extra}`];
}

/** ENGINE §18.3 step 2: free text first (≤ 120 words each), one answer per id; the mock gets the agent's numbers and the shared value key. */
export function buildPanelAnswerPrompt(input: { readonly blockA: string; readonly blockB: string; readonly blockC: string; readonly questions: readonly PanelQuestion[]; readonly plan: PanelPlan; readonly mock: Omit<PanelAnswerMock, "questions"> }): BuiltPrompt<PanelAnswerMock> {
  return {
    instructions: [block(input.blockA, true), block(input.blockB, true), block(input.blockC)],
    prompt: lines("Answer every question below in your own words, at most 120 words each. Reply with JSON { answers: [{ questionId, text }] } using the ids in brackets.", "", ...input.questions.flatMap((q) => questionLines(q, input.plan))),
    mock: { ...input.mock, questions: mockQuestions(input.questions, input.plan) },
  };
}
