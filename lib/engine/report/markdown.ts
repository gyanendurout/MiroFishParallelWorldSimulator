// lib/engine/report/markdown.ts — the cached Markdown export (ENGINE §17.9, FR-EXP-01)
import type { ReportRecord } from "@/lib/db/repositories";
import type { ChartSpec, EvidencePack, ReportAudit, ReportSection } from "@/lib/engine/schemas";
import { EVIDENCE_GRADE_LABEL, MOCK_MODE_LABEL, REPORT_TEMPLATES, SYNTHETIC_EVIDENCE_LABEL } from "@/lib/templates";

import { buildChartTables, type ChartTables } from "./charts";
import { printMarker } from "./citations";

const fmt = (v: number | null | undefined): string => (v === null || v === undefined ? "n/a" : v.toFixed(2));
/** Markdown table cells: backslashes, pipes and `<` escaped (no raw HTML from simulated text), whitespace flattened. */
export const mdCell = (text: string): string => text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/</g, "&lt;").replace(/\s+/g, " ").trim();
const cell = mdCell;
const row = (cells: readonly string[]): string => `| ${cells.join(" | ")} |`;
const plainTable = (head: readonly string[], rows: readonly (readonly string[])[]): string[] => [row(head.map(cell)), `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => row(r.map(cell)))];
const POST_MARKER = /\[\[(P\d+)\]\]/g;
const NARRATIVE_MARKER = /\[\[(N\d+)\]\]/g;

function chartMd(chart: ChartSpec, k: number, tables: ChartTables, pack: EvidencePack | null): string[] {
  const series = chart.series.map((s) => ({ s, table: tables[s.key] }));
  const xs = [...new Set(series.flatMap(({ table: t }) => (t?.points ?? []).map((p) => p.x)))];
  const head = [chart.x.label, ...series.flatMap(({ s }) => [`${s.label} (median)`, ...(s.band ? [`${s.label} (10–90%)`] : [])])];
  const rows = xs.map((x) => [String(x), ...series.flatMap(({ s, table: t }) => {
    const p = t?.points.find((q) => q.x === x);
    return [fmt(p?.median), ...(s.band ? [`${fmt(p?.p10)}–${fmt(p?.p90)}`] : [])];
  })]);
  return [`**Figure ${k}. ${withPrintedMarkers(chart.title, pack)}**`, "", withPrintedMarkers(chart.caption, pack), "", ...plainTable(head, rows), "", `*Base: ${chart.base}*`, ""];
}

/** Markers print as `[post 3f2a]` (last 4 hex, ENGINE §17.6 rule 6) and `[narrative N3]`. */
export function withPrintedMarkers(body: string, pack: EvidencePack | null): string {
  const ids = new Map((pack?.posts ?? []).map((p) => [p.ref, p.postId]));
  return body.replace(POST_MARKER, (m: string, ref: string) => {
    const id = ids.get(ref);
    return id ? printMarker(id) : m;
  }).replace(NARRATIVE_MARKER, (_m: string, ref: string) => `[narrative ${ref}]`);
}

function sectionTables(s: ReportSection, pack: EvidencePack | null): string[] {
  const table = (head: readonly string[], rows: readonly (readonly string[])[]): string[] => plainTable(head, rows.map((r) => r.map((c) => withPrintedMarkers(c, pack))));
  const risks = s.risks && s.risks.length > 0 ? [...table(["Risk", "Variant", "Probability", "Impact", "Proximity", "Recoverability", "Leading indicator", "Mitigation"], s.risks.map((r) => [r.title, r.letter, `${r.probability} (${fmt(r.probabilityValue)})`, r.impact, r.proximity, r.recoverability, r.leadingIndicator, r.mitigation])), ""] : [];
  const recs = s.recommendations && s.recommendations.length > 0 ? [...table(["#", "Recommendation", "Expected effect", "Confidence"], s.recommendations.map((r) => [String(r.rank), r.text, r.expectedEffect, `${Math.round(100 * r.confidence)}%`])), ""] : [];
  const gates = s.complianceConditions && s.complianceConditions.length > 0 ? [...table(["Compliance condition", "Status"], s.complianceConditions.map((c) => [c.text, c.open ? "open" : "resolved"])), ""] : [];
  return [...risks, ...recs, ...gates];
}

function citedRefs(report: ReportRecord): Set<string> {
  return new Set(report.sections.flatMap((s) => [...s.bodyMd.matchAll(POST_MARKER)].map((m) => m[1] ?? "")));
}

function citedPosts(report: ReportRecord, pack: EvidencePack): string[] {
  const refs = citedRefs(report);
  const posts = pack.posts.filter((p) => refs.has(p.ref));
  if (posts.length === 0) return [];
  return ["## Cited posts", "", ...plainTable(["Ref", "Post id", "Handle", "Segment", "Simulated time", "Text"], posts.map((p) => [p.ref, p.postId, p.authorHandle ?? "Narrator", p.authorSegmentId ?? "actor", p.simLabel, p.content])), ""];
}

function sectionsMd(report: ReportRecord, pack: EvidencePack | null, tables: ChartTables): string[] {
  const figures = report.sections.reduce<{ readonly start: readonly number[]; readonly next: number }>((acc, s) => ({ start: [...acc.start, acc.next], next: acc.next + s.charts.length }), { start: [], next: 1 }).start;
  return report.sections.flatMap((s, i) => [
    `## ${i + 1}. ${s.title}`, "",
    s.status === "ok" ? withPrintedMarkers(s.bodyMd, pack) : "_This section could not be written._", "",
    ...s.charts.flatMap((c, k) => chartMd(c, (figures[i] ?? 1) + k, tables, pack)),
    ...sectionTables(s, pack),
  ]);
}

function auditMd(audit: ReportAudit | null): string[] {
  if (!audit) return [];
  const verdict = audit.verdict ? ` Verdict: rule ${audit.verdict.rule}, final ${audit.verdict.final}${audit.verdict.ceilingApplied ? " (E4 ceiling applied)" : ""}${audit.verdict.clamped ? "; a writer move was refused" : ""}.` : "";
  return [
    "## How this report was built", "",
    `Evidence pack: ${audit.evidence.posts} posts, ${audit.evidence.narratives} narratives, ${audit.evidence.replicas} replicas, ${audit.evidence.rounds} rounds. Citations kept: ${audit.citations.kept}; dropped: ${audit.citations.dropped}. Charts kept: ${audit.charts.kept}; dropped: ${audit.charts.dropped.length}.${verdict}`, "",
    `Models: writer ${audit.models.writer}, analyst ${audit.models.analyst}. Cost: report $${audit.cost.reportUsd.toFixed(4)}, simulation $${audit.cost.simulationUsd.toFixed(4)}, total $${audit.cost.totalUsd.toFixed(4)}. Time: ${Math.round(audit.timing.elapsedMs / 1000)} s.`, "",
  ];
}

function headline(report: ReportRecord): string {
  if (report.verdict) return `**Verdict: ${report.verdict.label}** · evidence grade E4 (synthetic)`;
  return report.bottomLine ? `**Bottom line:** ${report.bottomLine.text}` : "";
}

/** Facade (FR-EXP-01, ENGINE §17.9): the Markdown export of a finished report; the labels of §17.7 verbatim. */
export function renderReportMarkdown(input: { readonly report: ReportRecord; readonly question: string }): string {
  const { report } = input;
  const pack = report.evidencePack;
  const kicker = `Simulated · ${REPORT_TEMPLATES[report.template].label} · ${input.question.replace(/\s+/g, " ").trim()} · ${report.createdAt.toISOString().slice(0, 10)}${report.isMock ? " · Mock mode" : ""}`;
  return [
    `# ${report.title.replace(/\s+/g, " ").trim()}`, "", kicker, "", headline(report), "",
    ...sectionsMd(report, pack, pack ? buildChartTables(pack) : {}), ...auditMd(report.audit),
    `*${SYNTHETIC_EVIDENCE_LABEL} · ${EVIDENCE_GRADE_LABEL}*`, "", ...(report.isMock ? [`*${MOCK_MODE_LABEL}*`, ""] : []), ...(pack ? citedPosts(report, pack) : []),
  ].join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
