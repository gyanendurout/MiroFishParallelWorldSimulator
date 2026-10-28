import type { PanelMapMock } from "@/lib/ai/mock";
import type { PanelQuestion } from "@/lib/engine/schemas";

import { mockQuestions, type PanelPlan } from "./panel-answer";
import { block, lines, untrusted, UNTRUSTED_RULE, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "panel-map@1";
const LIKELIHOOD = ["1 I would definitely not buy it", "2 I would probably not buy it", "3 I might or might not buy it", "4 I would probably buy it", "5 I would definitely buy it"];

function anchors(q: PanelQuestion): string {
  if (q.type === "price_gg") return `ids ${q.id}@<price>: value 1–5 — ${LIKELIHOOD.join("; ")}`;
  if (q.type === "price_psm") return "values = [too cheap, bargain, getting expensive, too expensive] in USD";
  if (q.type === "scale" && q.scale) return `value ${q.scale.min}–${q.scale.max}: ${q.scale.anchors.map((a, i) => untrusted("fact", `${q.id}.anchor${i}`, a)).join(" / ")}`;
  if (q.type === "yesno") return "value 1 = yes, 0 = no";
  if (q.type === "choice" && q.choiceMode === "best_worst") return `ids ${q.id}#<set>: values = [best, worst] as positions 0–3 within the set shown`;
  if (q.type === "choice") return `value = option index: ${(q.options ?? []).map((o, i) => `${i} ${untrusted("fact", `${q.id}.option${i}`, o)}`).join(", ")}`;
  return "open question: value null";
}

/**
 * Analyst model (ENGINE §18.3 step 2): one call per batch, SSR-style anchors. The mock recomputes every agent's values from the
 * same question list the answers used (`plan` only fixes how many MaxDiff sets each question has; rung order does not matter).
 */
export function buildPanelMapPrompt(input: { readonly questions: readonly PanelQuestion[]; readonly answers: readonly { readonly agentRef: string; readonly answerId: string; readonly text: string }[]; readonly plan: PanelPlan; readonly mock: Omit<PanelMapMock, "questions"> }): BuiltPrompt<PanelMapMock> {
  const system = lines("You map free-text survey answers to the question's scale. Map the meaning, not the tone. Use null when the answer does not address the question.", "Reply with JSON { mappings: [{ agentRef, questionId, value, values, label, confidence }] } where questionId is the answer id.", UNTRUSTED_RULE);
  return {
    instructions: [block(system)],
    prompt: lines("Questions:", ...input.questions.map((q) => `- ${q.id}: ${untrusted("fact", `${q.id}.text`, q.text)} → ${anchors(q)}`), "", "Answers:", ...input.answers.map((a) => untrusted("reply", `${a.agentRef}/${a.answerId}`, a.text))),
    mock: { ...input.mock, questions: mockQuestions(input.questions, input.plan) },
  };
}
