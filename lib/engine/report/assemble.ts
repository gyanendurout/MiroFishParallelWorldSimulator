// lib/engine/report/assemble.ts — step assemble (ENGINE §17.6–§17.9) and the job's onFailure
import type { ReportRecord } from "@/lib/db/repositories";
import type { EvidencePack, ReportAudit, ReportSection, ReportSectionDef } from "@/lib/engine/schemas";
import { REPORT_TEMPLATES } from "@/lib/templates";

import { modelLabel, stepNames } from "../calls";
import { REPORT } from "../constants";
import { domainEvent, stepResult, type DomainEvent, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import { quoteMatches, topUpQuotes, validateCitations, type CitablePost, type DroppedCitation } from "./citations";
import { renderReportMarkdown } from "./markdown";
import { checkStructuredFields } from "./structured-citations";
import { reportProgress, writerSectionIds } from "./progress";
import { methodologyBlock, SECTION_PROMPT_VERSION } from "./sections";
import { renderPredictionsMd, SUMMARY_PROMPT_VERSION } from "./summary";
import { REPORT_PIPELINE_VERSION } from "./template";

const TOP_UP_TARGETS = ["narratives", "verbatims", "narratives-and-risks"] as const;
type Models = { readonly writer: string; readonly analyst: string };
type Checked = { readonly section: ReportSection; readonly kept: number; readonly dropped: readonly DroppedCitation[]; readonly quoted: readonly string[] };

/** The template's deterministic sections (ENGINE §17.2 "D"); predictions was written by the summary step and is kept. */
function deterministicSection(def: ReportSectionDef, pack: EvidencePack, report: ReportRecord, models: Models): ReportSection {
  const existing = report.sections.find((s) => s.id === def.id && s.status === "ok" && s.bodyMd !== "");
  if (existing && def.id !== "methodology") return existing;
  const panel = pack.panels[0];
  const body: Readonly<Record<string, string>> = {
    methodology: methodologyBlock(pack, { isMock: report.isMock, models }), predictions: renderPredictionsMd(report.predictions),
    "question-and-unit": `Question: ${pack.scenario.question}\n\nUnit: one simulated agent's answers in the panel "${panel?.title ?? "none"}" (prices in USD).`,
    "panel-sample": panel ? `Panel ${panel.ref}: n = ${panel.n}. Segments: ${pack.segments.map((s) => s.id).join(", ")}.` : "No panel was run.",
    concept: pack.groups.map((g) => `- ${g.letter} (${g.label}): ${Object.entries(g.variables).map(([k, v]) => `${k} = ${String(v)}`).join(", ") || "baseline"}`).join("\n"),
  };
  return { id: def.id, title: def.title, status: "ok", attempts: 1, bodyMd: (body[def.id] ?? "").slice(0, REPORT.maxBodyChars), charts: [], evidence: [] };
}

function orderedSections(report: ReportRecord, pack: EvidencePack, models: Models): ReportSection[] {
  return REPORT_TEMPLATES[report.template].sections.map((def) => {
    if (def.deterministic) return deterministicSection(def, pack, report, models);
    const found = report.sections.find((s) => s.id === def.id);
    return found && found.status === "ok" ? withRequiredNotes(found, pack) : { id: def.id, title: def.title, status: "failed" as const, attempts: found?.attempts ?? 0, bodyMd: "", charts: [], evidence: [], ...(found?.error ? { error: found.error } : {}) };
  });
}

/** ENGINE §17.2 statements a section must make whatever the writer wrote (FR-RPT-14: "no panel run"; "single variant"). */
const REQUIRED_NOTES: readonly { readonly id: string; readonly applies: (pack: EvidencePack) => boolean; readonly phrase: string; readonly note: string }[] = [
  { id: "price-value", applies: (pack) => pack.panels.length === 0, phrase: "no panel run", note: "_No panel run: price perception is read from intent across the price variants only._" },
  { id: "comparison", applies: (pack) => pack.groups.length === 1, phrase: "single variant", note: "_Single variant: only the baseline (A) was simulated, so there is nothing to compare against._" },
];

function withRequiredNotes(s: ReportSection, pack: EvidencePack): ReportSection {
  const missing = REQUIRED_NOTES.filter((n) => n.id === s.id && s.status === "ok" && n.applies(pack) && !s.bodyMd.toLowerCase().includes(n.phrase));
  // the cut can split a trailing quote; citation validation runs afterwards and drops it (fail closed)
  return missing.reduce((acc, n) => ({ ...acc, bodyMd: `${n.note}\n\n${acc.bodyMd}`.slice(0, REPORT.maxBodyChars) }), s);
}

const citable = (pack: EvidencePack): CitablePost[] => pack.posts.map((p) => ({ ref: p.ref, postId: p.postId, content: p.content, engagement: p.engagement }));

/** Rules 2–4: bodies and short writer fields validated, evidence[] entries re-checked against their post and de-duplicated. */
function checkSection(s: ReportSection, pack: EvidencePack): Checked {
  if (s.status !== "ok") return { section: s, kept: 0, dropped: [], quoted: [] };
  const v = validateCitations(s.bodyMd, citable(pack), pack.narratives);
  const fields = checkStructuredFields(s, citable(pack), pack);
  const posts = new Map(pack.posts.map((p) => [p.ref, p]));
  const evidence = s.evidence.filter((e, i) => posts.get(e.ref)?.postId === e.postId && (e.quote === null || quoteMatches(e.quote, posts.get(e.ref)?.content ?? "")) && s.evidence.findIndex((x) => x.ref === e.ref && x.quote === e.quote) === i);
  return { section: { ...fields.section, bodyMd: v.bodyMd, evidence }, kept: v.kept, dropped: [...v.dropped, ...fields.dropped], quoted: v.quotedRefs };
}

/** Rule 5: top up to 10 validated quotes in narratives / verbatims / narratives-and-risks (else another writer section the block fits in). */
function withTopUp(checked: readonly Checked[], pack: EvidencePack, writerIds: ReadonlySet<string>): Checked[] {
  const quoted = new Set(checked.flatMap((c) => c.quoted));
  const eligible = citable(pack).filter((p) => p.content.length >= REPORT.eligibleQuoteMinChars);
  const block = topUpQuotes({ validatedQuotes: quoted.size, eligible, alreadyQuoted: quoted });
  if (block === null) return [...checked];
  const fits = (c: Checked): boolean => c.section.status === "ok" && c.section.bodyMd.length + block.length + 2 <= REPORT.maxBodyChars;
  const preferred = TOP_UP_TARGETS.flatMap((id) => checked.filter((c) => c.section.id === id && fits(c)));
  const target = preferred[0] ?? checked.toReversed().find((c) => writerIds.has(c.section.id) && fits(c));
  if (!target) return [...checked];
  return checked.map((c) => (c === target ? checkSection({ ...c.section, bodyMd: `${c.section.bodyMd}\n\n${block}` }, pack) : c));
}

type EventRow = { readonly code: string; readonly data: Record<string, unknown> | null };
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** The latest attempt's `report.section_written` ms and chart drops per section (a retried section counts once). */
function sectionEventFacts(events: readonly EventRow[], sections: readonly ReportSection[]) {
  const attemptOf = new Map(sections.map((s) => [s.id, s.attempts]));
  const current = (e: EventRow): boolean => num(e.data?.attempt) === (attemptOf.get(str(e.data?.sectionId)) ?? -1);
  const drops = events.filter((e) => e.code === "report.chart_dropped" && current(e)).map((e) => ({ sectionId: str(e.data?.sectionId), chartId: str(e.data?.chartId), reason: str(e.data?.reason) }));
  const ms = new Map(events.filter((e) => e.code === "report.section_written" && current(e)).map((e) => [str(e.data?.sectionId), num(e.data?.ms)]));
  // the latest summary step decides (a summary re-run after a partial retry replaces the earlier flag)
  const summary = events.findLast((e) => e.code === "report.summary_written");
  return { drops, ms, clamped: summary?.data?.clamped === true };
}

const EVENT_PAGE = 1000;
const MAX_EVENT_PAGES = 20;

/** Every job event of the report, oldest first, in pages (bounded). */
async function reportEvents(ctx: EngineContext, reportId: string): Promise<EventRow[]> {
  const rows: EventRow[] = [];
  let afterSeq = 0;
  for (let page = 0; page < MAX_EVENT_PAGES; page += 1) {
    const batch = await ctx.repos.jobEvents.list({ refType: "report", refId: reportId, afterSeq, limit: EVENT_PAGE });
    rows.push(...batch);
    const last = batch.at(-1);
    if (batch.length < EVENT_PAGE || !last) break;
    afterSeq = last.seq;
  }
  return rows;
}

async function auditInputs(ctx: EngineContext, report: ReportRecord, sections: readonly ReportSection[]) {
  const [events, reportCost, sectionCosts] = await Promise.all([
    reportEvents(ctx, report.id), ctx.repos.llmCalls.sumByRef({ refType: "report", refId: report.id }),
    Promise.all(sections.map((s) => ctx.repos.llmCalls.sumByRef({ refType: "report", refId: report.id, stepPrefix: stepNames.section(s.id) }))),
  ]);
  return { ...sectionEventFacts(events, sections), reportUsd: reportCost.costUsd, sectionUsd: sectionCosts.map((c) => c.costUsd) };
}

function numericOnlyRows(pack: EvidencePack): ReportAudit["numericOnly"] {
  return pack.groups.flatMap((g) => (["sentimentMean", "intentMean"] as const).flatMap((m) => {
    const full = pack.finals[g.letter]?.[m].median;
    const numeric = pack.finals[g.letter]?.[`numericOnly.${m}`].median;
    return full === null || full === undefined || numeric === null || numeric === undefined ? [] : [{ metric: m, letter: g.letter, full, numericOnly: numeric }];
  }));
}

async function buildAudit(ctx: EngineContext, report: ReportRecord, pack: EvidencePack, checked: readonly Checked[], models: Models): Promise<ReportAudit> {
  const a = await auditInputs(ctx, report, checked.map((c) => c.section));
  const now = ctx.clock.now();
  const started = report.startedAt ?? now;
  const v = report.verdict;
  return {
    evidence: { ...pack.stats, hash: pack.hash }, models, promptVersions: { pipeline: REPORT_PIPELINE_VERSION, reportSection: SECTION_PROMPT_VERSION, reportSummary: SUMMARY_PROMPT_VERSION },
    seeds: pack.groups.map((g) => ({ letter: g.letter, baseSeed: g.baseSeed })),
    sections: checked.map((c, i) => ({ id: c.section.id, title: c.section.title, status: c.section.status, attempts: c.section.attempts, ms: a.ms.get(c.section.id) ?? 0, costUsd: a.sectionUsd[i] ?? 0, quotesKept: c.kept, quotesDropped: c.dropped.length, chartsKept: c.section.charts.length, chartsDropped: a.drops.filter((d) => d.sectionId === c.section.id).length })),
    citations: { kept: checked.reduce((s, c) => s + c.kept, 0), dropped: checked.reduce((s, c) => s + c.dropped.length, 0), droppedRefs: checked.flatMap((c) => c.dropped.map((d) => ({ sectionId: c.section.id, ref: d.ref, reason: d.reason }))) },
    charts: { kept: checked.reduce((s, c) => s + c.section.charts.length, 0), dropped: a.drops },
    verdict: v ? { rule: v.ruleValue, final: v.value, ceilingApplied: v.ceilingApplied, override: v.override ? `${v.override.from} → ${v.override.to}: ${v.override.reason}` : null, clamped: a.clamped } : null,
    numericOnly: numericOnlyRows(pack),
    timing: { startedAt: started.toISOString(), completedAt: now.toISOString(), elapsedMs: Math.max(0, now.getTime() - started.getTime()) },
    cost: { reportUsd: a.reportUsd, simulationUsd: pack.cost.simulationUsd, totalUsd: Number((a.reportUsd + pack.cost.simulationUsd).toFixed(6)) }, isMock: report.isMock,
  };
}

function citationEvents(audit: ReportAudit): DomainEvent[] {
  const dropped = audit.citations.droppedRefs;
  return dropped.length > 0 ? [domainEvent("warn", "report.citation_dropped", `${dropped.length} citations dropped`, { refs: dropped.map((d) => `${d.sectionId}:${d.ref}:${d.reason}`) })] : [];
}

/** Step assemble: deterministic sections, citations, top-up, sections, audit, cost, Markdown, generating → ready | partial. */
export const assembleStep: EngineStep<{ reportId: string }, { status: "ready" | "partial"; quotes: number; dropped: number }> = async (ctx, { reportId }) => {
  const report = must(await ctx.repos.reports.findById(reportId), "Report");
  const pack = must(report.evidencePack, "Evidence pack");
  const models: Models = { writer: modelLabel(ctx, "writer"), analyst: modelLabel(ctx, "analyst") };
  const checked = withTopUp(orderedSections(report, pack, models).map((s) => checkSection(s, pack)), pack, new Set(writerSectionIds(report.template)));
  const audit = await buildAudit(ctx, report, pack, checked, models);
  const status = checked.some((c) => c.section.status !== "ok") ? "partial" : "ready";
  const sections = checked.map((c) => c.section);
  const scenario = must(await ctx.repos.scenarios.findById(report.scenarioId), "Scenario");
  for (const section of sections) await ctx.repos.reports.upsertSection(reportId, section);
  const markdown = renderReportMarkdown({ report: { ...report, sections, audit, status }, question: scenario.question });
  await ctx.repos.transaction(async (tx) => {
    await tx.reports.update(reportId, { audit, markdown, costUsd: audit.cost.reportUsd });
    await tx.reports.transition(reportId, status, { completedAt: ctx.clock.now() });
  });
  const total = reportProgress(report.template, "assemble", 0).total;
  return stepResult({ status, quotes: audit.citations.kept, dropped: audit.citations.dropped }, citationEvents(audit), reportProgress(report.template, "assemble", total));
};

/** onFailure of generate-report (DM §8.4): failed with ErrorInfo; finished sections stay. The driver writes the `error` event. */
export async function failReport(ctx: EngineContext, input: { readonly reportId: string; readonly error: { readonly code: string; readonly message: string } }): Promise<void> {
  const report = await ctx.repos.reports.findHeader(input.reportId);
  if (!report || report.status === "ready" || report.status === "failed") return;
  const error = { code: input.error.code, message: input.error.message.slice(0, 500), at: ctx.clock.now().toISOString() };
  await ctx.repos.transaction(async (tx) => {
    if (report.status === "generating") await tx.reports.transition(report.id, "failed", { error });
    else {
      await tx.reports.update(report.id, { status: "failed", error });
      await tx.jobEvents.appendStatus({ scenarioId: report.scenarioId, refType: "report", refId: report.id, from: report.status, to: "failed" });
    }
  });
}
