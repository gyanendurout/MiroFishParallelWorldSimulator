// lib/engine/report/summary.ts — step summary-and-predictions (ENGINE §17.2, §17.4, §17.5; D22)
import { mockSeedKey } from "@/lib/ai/mock";
import { buildReportSummaryPrompt, PROMPT_VERSION } from "@/lib/ai/prompts/report-summary";
import type { ReportRecord } from "@/lib/db/repositories";
import { normalizeReportSummary, ReportSummaryLLMSchema, ReportSummarySchema, SCALAR_METRIC_KEYS, type EvidencePack, type Prediction, type ReportSection, type ReportSummary, type Verdict, type VerdictInputs, type VerdictValue } from "@/lib/engine/schemas";
import { REPORT_TEMPLATES } from "@/lib/templates";

import { callSettings, stepNames } from "../calls";
import { domainEvent, stepResult, type DomainEvent, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import { buildPredictions, METRIC_LABEL } from "./predictions";
import { reportProgress, writerSectionIds } from "./progress";
import { finalizeVerdict, ruleVerdict, verdictCeiling, VERDICT_ORDER, type WriterVerdict } from "./verdict";

export const SUMMARY_PROMPT_VERSION = PROMPT_VERSION;
const DEFAULT_PICKS = ["intentMean", "sentimentMean", "awarenessRate", "negShare"] as const;
/** Characters of one section draft the summary writer sees. */
const DRAFT_CHARS = 600;
const fmt = (v: number | null): string => (v === null ? "n/a" : v.toFixed(2));

/** The writer's verdict draft (Phase 1 ReportSummary.verdict) as the one-step override request of ENGINE §17.5. */
export function toWriterVerdict(v: ReportSummary["verdict"]): WriterVerdict {
  if (v === null) return { to: null, reason: "", conditions: [], whatWouldChangeOurMind: [] };
  return { to: v.value, reason: (v.overrideReason ?? "").trim(), conditions: v.conditions, whatWouldChangeOurMind: v.whatWouldChangeOurMind };
}

/** Markdown table cells: pipes escaped, whitespace flattened. */
export const cell = (text: string): string => text.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

export function renderVerdictMd(v: Verdict): string {
  return [
    `**Verdict: ${v.label}** · evidence grade E4 (synthetic)`, "",
    v.ceilingApplied ? `The rule gives ${v.ruleValue}; the E4 ceiling caps it at conditional go until human evidence is attached.` : `Rule verdict: ${v.ruleValue}.`,
    ...(v.override ? [`The writer moved it from ${v.override.from} to ${v.override.to}: ${v.override.reason}`] : []), "",
    "### Evidence", "", "| Metric | Variant | Median | 10–90% | Threshold | Passes |", "|---|---|---|---|---|---|",
    ...v.evidenceTable.map((r) => `| ${r.metric} | ${r.letter} | ${fmt(r.median)} | ${fmt(r.p10)}–${fmt(r.p90)} | ${r.threshold} | ${r.passes ? "yes" : "no"} |`), "",
    "### Conditions", "", ...v.conditions.map((c) => `- (${c.kind}) ${c.text}${c.owner ? ` — owner: ${c.owner}` : ""}`), "",
    "### What would change our mind", "", ...v.whatWouldChangeOurMind.map((t) => `- ${t}`),
  ].join("\n");
}

export function renderPredictionsMd(predictions: readonly Prediction[]): string {
  if (predictions.length === 0) return "No headline predictions.";
  return ["| Metric | Variant | Median | 10–90% | Confidence | Basis |", "|---|---|---|---|---|---|", ...predictions.map((p) => `| ${p.label} | ${p.letter} | ${fmt(p.median)} | ${fmt(p.p10)}–${fmt(p.p90)} | ${p.confidenceWord} | ${cell(p.basis)} |`)].join("\n");
}

/** The capped verdict the writer starts from (rule, then the E4 / compliance ceiling). */
function cappedVerdict(inputs: VerdictInputs, humanEvidenceAttached: boolean): VerdictValue {
  const rule = ruleVerdict(inputs);
  const ceiling = verdictCeiling({ humanEvidenceAttached, openCompliance: inputs.openCompliance });
  return VERDICT_ORDER.indexOf(rule) > VERDICT_ORDER.indexOf(ceiling) ? ceiling : rule;
}

function summaryPrompt(report: ReportRecord, pack: EvidencePack, inputs: VerdictInputs | null) {
  const titles = new Map(REPORT_TEMPLATES[report.template].sections.map((s) => [s.id, s.title]));
  const writer = new Set(writerSectionIds(report.template));
  const letters = pack.groups.map((g) => g.letter);
  return buildReportSummaryPrompt({
    question: pack.scenario.question, subject: pack.scenario.subject.name, baselineLabel: pack.groups[0]?.label ?? "A", hasVerdict: REPORT_TEMPLATES[report.template].hasVerdict,
    ruleVerdict: inputs ? cappedVerdict(inputs, report.humanEvidenceAttached) : null, metrics: [...SCALAR_METRIC_KEYS],
    finals: pack.groups.map((g) => `${g.letter} (${g.label}): intent ${fmt(pack.finals[g.letter]?.intentMean.median ?? null)}, sentiment ${fmt(pack.finals[g.letter]?.sentimentMean.median ?? null)}, negative share ${fmt(pack.finals[g.letter]?.negShare.median ?? null)}`),
    lifts: pack.lifts.filter((l) => l.metric === "intentMean").map((l) => `${l.variant} intent ${fmt(l.median)} [${fmt(l.p10)}, ${fmt(l.p90)}] ${l.classification}`),
    drafts: report.sections.filter((s) => writer.has(s.id) && s.status === "ok").map((s) => ({ id: s.id, title: titles.get(s.id) ?? s.title, text: s.bodyMd.slice(0, DRAFT_CHARS) })),
    predictions: [...DEFAULT_PICKS.map((metric) => ({ metric, letter: "A", label: METRIC_LABEL[metric] })), ...letters.slice(1).map((letter) => ({ metric: "intentMean", letter, label: METRIC_LABEL.intentMean }))],
  });
}

async function writeSummary(ctx: EngineContext, report: ReportRecord, pack: EvidencePack, inputs: VerdictInputs | null): Promise<ReportSummary> {
  const prompt = summaryPrompt(report, pack, inputs);
  const result = await ctx.ai.structured({
    ...callSettings(ctx.env, "report_summary"), signal: ctx.signal, purpose: "report_summary", promptVersion: PROMPT_VERSION, llmSchema: ReportSummaryLLMSchema, schema: ReportSummarySchema,
    normalize: (raw) => normalizeReportSummary(raw, { letters: pack.groups.map((g) => g.letter), hasVerdict: REPORT_TEMPLATES[report.template].hasVerdict, fallbackTitle: pack.scenario.question }),
    instructions: prompt.instructions, prompt: prompt.prompt, ref: { scenarioId: report.scenarioId, refType: "report", refId: report.id, reportId: report.id }, stepId: stepNames.summary,
    mockContext: prompt.mock, mockSeedKey: mockSeedKey(report.seed, "report_summary", 0, 0),
  });
  return result.value;
}

/** The writtenLast sections and the deterministic predictions section (it needs the picks). */
function summarySections(report: ReportRecord, draft: ReportSummary, predictions: readonly Prediction[], verdict: Verdict | null): ReportSection[] {
  const body: Readonly<Record<string, string>> = {
    verdict: verdict ? renderVerdictMd(verdict) : "", "executive-summary": draft.executiveSummaryMd, predictions: renderPredictionsMd(predictions),
    "bottom-line": draft.bottomLine ? `**${draft.bottomLine.text}** (confidence ${Math.round(100 * draft.bottomLine.confidence)}%)\n\n${draft.executiveSummaryMd}` : draft.executiveSummaryMd,
  };
  return REPORT_TEMPLATES[report.template].sections.filter((s) => s.writtenLast || s.id === "predictions").map((s) => ({
    id: s.id, title: s.title, status: "ok" as const, attempts: (report.sections.find((x) => x.id === s.id)?.attempts ?? 0) + 1, bodyMd: (body[s.id] ?? draft.executiveSummaryMd).slice(0, 6000), charts: [], evidence: [],
    ...(s.id === "verdict" && verdict ? { verdict } : {}),
  }));
}

/** The risks section's open compliance conditions feed openCompliance (§17.5); a failed risks section has none. */
export function hasOpenCompliance(sections: readonly ReportSection[]): boolean {
  return sections.some((s) => s.status === "ok" && (s.complianceConditions ?? []).some((c) => c.open));
}

function clampEvent(rule: VerdictValue, requested: VerdictValue | null, final: VerdictValue): DomainEvent {
  return domainEvent("warn", "report.verdict_clamped", `Writer verdict ${requested ?? "none"} refused; kept ${final}`, { rule, requested, final });
}

/** Step summary-and-predictions (D22): after every writer section. */
export const summaryStep: EngineStep<{ reportId: string }, { title: string; predictions: number; verdict: string | null; clamped: boolean }> = async (ctx, { reportId }) => {
  const report = must(await ctx.repos.reports.findById(reportId), "Report");
  const pack = must(report.evidencePack, "Evidence pack");
  const inputs = REPORT_TEMPLATES[report.template].hasVerdict && pack.verdictInputs ? { ...pack.verdictInputs, openCompliance: hasOpenCompliance(report.sections) } : null;
  const draft = await writeSummary(ctx, report, pack, inputs);
  const predictions = buildPredictions({ finals: pack.finals, picks: draft.predictions });
  const final = inputs ? finalizeVerdict({ inputs, humanEvidenceAttached: report.humanEvidenceAttached, writer: toWriterVerdict(draft.verdict) }) : null;
  const verdict = final?.verdict ?? null;
  for (const section of summarySections(report, draft, predictions, verdict)) await ctx.repos.reports.upsertSection(reportId, section);
  await ctx.repos.reports.update(reportId, { title: draft.title, predictions, verdict, bottomLine: draft.bottomLine });
  const events = final?.clamped && verdict ? [clampEvent(verdict.ruleValue, draft.verdict?.value ?? null, verdict.value)] : [];
  const done = writerSectionIds(report.template).length + 2;
  return stepResult({ title: draft.title, predictions: predictions.length, verdict: verdict?.value ?? null, clamped: final?.clamped ?? false }, events, reportProgress(report.template, "summary", done));
};
