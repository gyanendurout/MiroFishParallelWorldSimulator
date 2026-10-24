// lib/engine/report/sections.ts — writer section steps (ENGINE §17.2–§17.3, D22)
import { mockSeedKey } from "@/lib/ai/mock";
import { buildReportSectionPrompt, PROMPT_VERSION } from "@/lib/ai/prompts/report-section";
import type { ReportRecord } from "@/lib/db/repositories";
import { normalizeReportSection, ReportSectionDraftLLMSchema, ReportSectionSchema, type ChartSpecLLM, type ChartType, type DroppedChart, type EvidencePack, type ReportSection, type ReportSectionDef, type ReportTemplate } from "@/lib/engine/schemas";
import { EVIDENCE_GRADE_LABEL, MOCK_MODE_LABEL, REPORT_TEMPLATES, SYNTHETIC_EVIDENCE_LABEL } from "@/lib/templates";
import { UpstreamAiError } from "@/lib/utils/errors";

import { callSettings, stepNames } from "../calls";
import { REPORT } from "../constants";
import { domainEvent, stepResult, type DomainEvent, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import { buildChartTables, chartContext } from "./charts";
import { quoteMatches } from "./citations";
import { reportProgress, writerSectionIds } from "./progress";
import { sectionBrief } from "./section-briefs";
import { POST_HEAVY_INPUTS, sectionEvidence } from "./section-inputs";

export const SECTION_PROMPT_VERSION = PROMPT_VERSION;
const FEW_POSTS = 12;
const MANY_POSTS = 40;

const writerSections = (template: ReportTemplate): ReportSectionDef[] => {
  const ids = new Set(writerSectionIds(template));
  return REPORT_TEMPLATES[template].sections.filter((s) => ids.has(s.id));
};

/** D22: writer section steps run in parallel, except those that read the other drafts (`sectionDrafts`), which run after them. */
export function sectionPlan(template: ReportTemplate): { first: string[]; second: string[] } {
  const writer = writerSections(template);
  return { first: writer.filter((s) => !s.inputs.includes("sectionDrafts")).map((s) => s.id), second: writer.filter((s) => s.inputs.includes("sectionDrafts")).map((s) => s.id) };
}

/** After Phase 1's normalizeReportSection: evidence quotes must match their post, risks name a reported variant, recommendations a real section. */
export function refineSection(section: ReportSection, c: { readonly pack: EvidencePack; readonly sectionIds: readonly string[] }): ReportSection {
  const posts = new Map(c.pack.posts.map((p) => [p.ref, p]));
  const letters = new Set<string>(c.pack.groups.map((g) => g.letter));
  return {
    ...section,
    evidence: section.evidence.filter((e) => posts.get(e.ref)?.postId === e.postId && (e.quote === null || quoteMatches(e.quote, posts.get(e.ref)?.content ?? ""))),
    ...(section.risks ? { risks: section.risks.map((r) => (letters.has(r.letter) ? r : { ...r, letter: "A" as const })) } : {}),
    ...(section.recommendations ? { recommendations: section.recommendations.map((r) => (c.sectionIds.includes(r.basisSectionId) ? r : { ...r, basisSectionId: section.id })) } : {}),
  };
}

const fmt2 = (v: number | null | undefined): string => (v === null || v === undefined ? "n/a" : v.toFixed(2));

/** ENGINE §17.2 methodology block (a deterministic section) with the mandatory labels of §17.7, verbatim from lib/templates. */
export function methodologyBlock(pack: EvidencePack, input: { readonly isMock: boolean; readonly models: { readonly writer: string; readonly analyst: string } | null }): string {
  const a = pack.groups[0];
  const numeric = pack.groups.map((g) => `${g.letter} full model ${fmt2(pack.finals[g.letter]?.intentMean.median)} vs numeric-only ${fmt2(pack.finals[g.letter]?.["numericOnly.intentMean"].median)}`).join("; ");
  return [
    `Population: ${a?.agents ?? 0} simulated agents in ${pack.segments.length} segments; ${pack.groups.length} variant(s), ${a?.replicasUsed ?? 0} replica(s) each over ${a?.schedule.rounds ?? 0} rounds (${a?.schedule.days ?? 0} simulated days).`,
    `Seeds: ${pack.groups.map((g) => `${g.letter} base seed ${g.baseSeed}`).join(", ")}.${input.models ? ` Models: writer ${input.models.writer}, analyst ${input.models.analyst}.` : ""}`,
    `Numeric-only comparison (purchase intent): ${numeric}.`,
    `Evidence pack: ${pack.stats.posts} posts, ${pack.stats.narratives} narratives, ${pack.stats.interviews} panels; hash ${pack.hash.slice(0, 12)}.`,
    `Simulation cost: $${pack.cost.simulationUsd.toFixed(4)} over ${pack.cost.llmCalls} model calls.`,
    `Evidence grade: ${EVIDENCE_GRADE_LABEL}. This is ${SYNTHETIC_EVIDENCE_LABEL}.`,
    "Limitations: simulated agents are not real buyers; results are directional and should be validated with a human panel and an in-market test.",
    ...(input.isMock ? [MOCK_MODE_LABEL] : []),
  ].join("\n\n");
}

/** The series the mock writer charts for each default chart type (the first matching table). */
const MOCK_CHART_KEY: Readonly<Record<ChartType, (key: string) => boolean>> = {
  trajectory: (k) => k === "A:intentMean", distribution: (k) => k === "hist:A:sentiment", share_of_voice: (k) => k === "A:sov:subject", segment_bars: (k) => k === "seg:A:intentMean",
  lift: (k) => k.startsWith("lift:"), psm: (k) => k.startsWith("psm:"), demand: (k) => k.startsWith("gg:"),
};
const X_KIND: Readonly<Record<ChartType, ChartSpecLLM["x"]["kind"]>> = { trajectory: "round", distribution: "bin", share_of_voice: "round", segment_bars: "segment", lift: "variant", psm: "price", demand: "price" };

function mockChart(def: ReportSectionDef, type: ChartType, key: string, i: number): ChartSpecLLM {
  return { id: `${def.id}-${i + 1}`, type, title: `${def.title}: ${key}`, caption: "Median across replicas with the 10–90% band.", series: [{ key, label: key, band: true }], x: { kind: X_KIND[type], label: X_KIND[type] }, y: { label: "Value", unit: "score", min: null, max: null } };
}

const byEngagement = (a: EvidencePack["posts"][number], b: EvidencePack["posts"][number]): number => b.engagement - a.engagement || a.ref.localeCompare(b.ref, "en", { numeric: true });

/** ReportSectionMock parts (ENGINE §19): numbers from finals and lifts, two eligible posts by section index, the default charts. */
function mockParts(def: ReportSectionDef, pack: EvidencePack, sectionIndex: number, keys: readonly string[]) {
  const eligible = pack.posts.filter((p) => p.content.length >= REPORT.eligibleQuoteMinChars).toSorted(byEngagement);
  const quotes = eligible.length === 0 ? [] : [0, 1].flatMap((k) => eligible[(2 * sectionIndex + k) % eligible.length] ?? []).map((p) => ({ ref: p.ref, content: p.content }));
  const lift = pack.lifts.find((l) => l.metric === "intentMean");
  return {
    paragraphs: [...pack.groups.map((g) => `In ${g.label} (${g.letter}), purchase intent ends at ${fmt2(pack.finals[g.letter]?.intentMean.median)} and the negative share at ${fmt2(pack.finals[g.letter]?.negShare.median)}.`), ...(lift ? [`Against the baseline, ${lift.variant} moves intent by ${fmt2(lift.median)} (${lift.classification.replace(/_/g, " ")}).`] : [])],
    quotes, charts: def.defaultCharts.flatMap((type, i) => keys.filter(MOCK_CHART_KEY[type]).slice(0, 1).map((key) => mockChart(def, type, key, i))).slice(0, REPORT.maxCharts),
    risks: def.id === "risks" ? pack.narratives.filter((n) => n.kind === "risk").map((n) => ({ title: n.title, description: n.summary, letter: n.letter, probability: "medium" as const, probabilityValue: 0.4, impact: "high" as const, proximity: "near" as const, recoverability: "moderate" as const, leadingIndicator: "Negative share above 30%", mitigation: "Address the concern with evidence" })) : [],
    recommendations: def.inputs.includes("sectionDrafts") ? ["Act on the strongest segment signal", "Test the leading price in market"] : [],
    complianceConditions: def.id === "risks" ? [{ text: "No certification or rule issue identified in the seeds or events", open: false }] : [],
  };
}

export const chartBase = (pack: EvidencePack): string => `n = ${pack.groups[0]?.agents ?? 0} agents × ${pack.groups[0]?.replicasUsed ?? 0} replicas, Day ${pack.groups[0]?.schedule.days ?? 0}`;

function sectionPrompt(report: ReportRecord, pack: EvidencePack, def: ReportSectionDef, keys: readonly string[]) {
  const ids = REPORT_TEMPLATES[report.template].sections.map((d) => d.id);
  const many = def.inputs.some((i) => POST_HEAVY_INPUTS.has(i));
  const posts = pack.posts.toSorted(byEngagement).slice(0, many ? MANY_POSTS : FEW_POSTS);
  return buildReportSectionPrompt({
    sectionId: def.id, title: def.title, brief: sectionBrief(def), question: pack.scenario.question, subject: pack.scenario.subject.name,
    evidence: sectionEvidence(def, pack, report.sections), chartKeys: keys,
    posts: posts.map((p) => ({ ref: p.ref, text: `${p.authorHandle ?? "Narrator"} · ${p.authorSegmentId ?? "actor"} · ${p.letter} · ${p.simLabel}: ${p.content}` })),
    narratives: pack.narratives.map((n) => ({ ref: n.ref, text: `${n.title} (${n.letter}, ${n.stance}, ${n.momentum}): ${n.summary}` })), mock: mockParts(def, pack, ids.indexOf(def.id), keys),
  });
}

async function writeSection(ctx: EngineContext, report: ReportRecord, pack: EvidencePack, def: ReportSectionDef, attempts: number) {
  const ids = REPORT_TEMPLATES[report.template].sections.map((d) => d.id);
  const keys = Object.keys(buildChartTables(pack));
  const prompt = sectionPrompt(report, pack, def, keys);
  let droppedCharts: readonly DroppedChart[] = [];
  const result = await ctx.ai.structured({
    ...callSettings(ctx.env, "report_section"), signal: ctx.signal, purpose: "report_section", promptVersion: PROMPT_VERSION, llmSchema: ReportSectionDraftLLMSchema, schema: ReportSectionSchema,
    normalize: (raw) => {
      const n = normalizeReportSection(raw, { id: def.id, title: def.title, attempts, postRefs: new Map(pack.posts.map((p) => [p.ref, p.postId])), charts: chartContext(pack, chartBase(pack)) });
      droppedCharts = n.droppedCharts;
      return n.section;
    },
    instructions: prompt.instructions, prompt: prompt.prompt, ref: { scenarioId: report.scenarioId, refType: "report", refId: report.id, reportId: report.id }, stepId: stepNames.section(def.id),
    mockContext: prompt.mock, mockSeedKey: mockSeedKey(report.seed, "report_section", 0, ids.indexOf(def.id)),
  });
  return { section: refineSection(result.value, { pack, sectionIds: ids }), droppedCharts };
}

/** Sections already finished (ok or failed) count towards progress: evidence-pack + finished writer sections. */
function sectionsDone(report: ReportRecord, justFinished: string): number {
  const writer = new Set(writerSectionIds(report.template));
  return 1 + report.sections.filter((s) => writer.has(s.id) && s.id !== justFinished && (s.status === "ok" || s.status === "failed")).length + 1;
}

function sectionEvents(sectionId: string, attempt: number, ms: number, dropped: readonly DroppedChart[]): DomainEvent[] {
  return [
    domainEvent("info", "report.section_written", `Section ${sectionId} written`, { sectionId, attempt, ms }),
    ...dropped.map((d) => domainEvent("warn", "report.chart_dropped", `Chart ${d.chartId} dropped: ${d.reason}`, { sectionId, attempt, chartId: d.chartId, reason: d.reason })),
  ];
}

/** Step section-{id} (ENGINE §17.3): one writer call; a failed section keeps the report going (FR-RPT-13); a retry overwrites the section. */
export const sectionStep: EngineStep<{ reportId: string; sectionId: string }, { status: "ok" | "failed"; charts: number; evidence: number }> = async (ctx, { reportId, sectionId }) => {
  const report = must(await ctx.repos.reports.findById(reportId), "Report");
  const pack = must(report.evidencePack, "Evidence pack");
  const def = must(writerSections(report.template).find((s) => s.id === sectionId), `Section ${sectionId}`);
  const attempts = (report.sections.find((s) => s.id === sectionId)?.attempts ?? 0) + 1;
  const writing: ReportSection = { id: def.id, title: def.title, status: "writing", attempts, bodyMd: "", charts: [], evidence: [] };
  const started = ctx.clock.now().getTime();
  await ctx.repos.reports.upsertSection(reportId, writing);
  const progress = reportProgress(report.template, "sections", sectionsDone(report, sectionId));
  try {
    const out = await writeSection(ctx, report, pack, def, attempts);
    await ctx.repos.reports.upsertSection(reportId, out.section);
    const events = sectionEvents(sectionId, attempts, ctx.clock.now().getTime() - started, out.droppedCharts);
    return stepResult({ status: "ok", charts: out.section.charts.length, evidence: out.section.evidence.length }, events, progress);
  } catch (error) {
    if (!(error instanceof UpstreamAiError)) throw error;
    await ctx.repos.reports.upsertSection(reportId, { ...writing, status: "failed", error: { code: error.code, message: error.message.slice(0, 500), at: ctx.clock.now().toISOString() } });
    return stepResult({ status: "failed", charts: 0, evidence: 0 }, [domainEvent("warn", "report.section_failed", `Section ${sectionId} failed`, { sectionId, attempt: attempts, code: error.code })], progress);
  }
};
