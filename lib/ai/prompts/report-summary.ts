// lib/ai/prompts/report-summary.ts
import type { ReportSummaryMock } from "@/lib/ai/mock";
import type { VerdictValue } from "@/lib/engine/schemas";

import { block, lines, untrusted, UNTRUSTED_RULE, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "report-summary@1";

export type ReportSummaryPromptInput = {
  readonly question: string; readonly subject: string; readonly baselineLabel: string; readonly hasVerdict: boolean; readonly ruleVerdict: VerdictValue | null;
  readonly finals: readonly string[]; readonly lifts: readonly string[];
  /** Verdict inputs, segment finals and compliance conditions (memo only; ENGINE §17.2 verdict inputs), pre-rendered. */
  readonly verdictFacts: readonly string[];
  /** Pack items the writer may cite ([[N…]] narratives, [[P…]] posts); model- or agent-written, so untrusted. */
  readonly citable: readonly { readonly ref: string; readonly text: string }[]; readonly drafts: readonly { readonly id: string; readonly title: string; readonly text: string }[]; readonly metrics: readonly string[];
  /** Mock only: the default prediction picks (ENGINE §19). */
  readonly predictions: ReportSummaryMock["predictions"];
};

/** Writer model: title, executive summary, verdict proposal or bottom line, prediction picks; drafts and the subject are untrusted (ENGINE §0.5). */
export function buildReportSummaryPrompt(input: ReportSummaryPromptInput): BuiltPrompt<ReportSummaryMock> {
  const system = lines(
    "You finish a decision report about a simulated online population: a finding-style title, an executive summary in Markdown (no HTML), and 4 to 8 headline prediction metrics with a one-line basis each.",
    input.hasVerdict
      ? "Propose the verdict: you may move the rule verdict one step up or down only with a reason that cites at least one item ([[P12]] or [[N3]]); add conditions (human_validation, product, compliance or marketing) and 2 to 4 things that would change our mind."
      : "Write a one-sentence bottom line (at most 200 characters) with a confidence from 0 to 1.",
    "Numbers come from the evidence; never invent them.", UNTRUSTED_RULE,
  );
  const prompt = lines(
    `Question: ${input.question}`, `Subject: ${untrusted("fact", "subject", input.subject)}`, `Baseline: ${input.baselineLabel}`, ...(input.ruleVerdict ? [`Rule verdict: ${input.ruleVerdict}`] : []), "",
    "Finals:", ...input.finals.map((f) => `- ${f}`), "Lifts:", ...(input.lifts.length === 0 ? ["- single variant"] : input.lifts.map((l) => `- ${l}`)), "",
    ...(input.verdictFacts.length === 0 ? [] : [untrusted("fact", "verdict inputs", input.verdictFacts.join("\n")), ""]),
    "Items you may cite:", ...(input.citable.length === 0 ? ["none"] : input.citable.map((c) => untrusted(c.ref.startsWith("P") ? "post" : "memory", c.ref, c.text))), "",
    "Section drafts:", ...(input.drafts.length === 0 ? ["none"] : input.drafts.map((d) => untrusted("memory", d.id, `${d.title}: ${d.text}`))), "",
    `Prediction metrics: ${input.metrics.join(", ")}`,
  );
  const mock: ReportSummaryMock = { subjectName: input.subject, baselineLabel: input.baselineLabel, ruleVerdict: input.ruleVerdict, bottomLine: null, sectionTitles: input.drafts.map((d) => d.title), predictions: [...input.predictions] };
  return { instructions: [block(system)], prompt, mock };
}
