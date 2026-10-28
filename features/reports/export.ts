import "server-only";

import { z } from "zod";

import {
  getRepositories,
  requireRow,
  type ReportRecord,
  type Repositories,
} from "@/lib/db/repositories";
import { renderReportMarkdown } from "@/lib/engine";
import type { EvidencePack } from "@/lib/engine/schemas";
import { toCsv, type CsvCell } from "@/lib/utils/csv";
import { InvalidStateError, NotFoundError, ValidationError } from "@/lib/utils/errors";

import type { ExportQuery } from "./schemas";

const NOT_READY: ReadonlySet<string> = new Set(["queued", "generating"]);
const SLUG_QUESTION_MAX = 48;
const SLUG_TABLE_MAX = 40;
const SHORT_ID_CHARS = 8;
const PREDICTIONS = [
  "metric",
  "label",
  "variant",
  "median",
  "p10",
  "p90",
  "n",
  "unit",
  "confidence",
  "confidence_word",
  "basis",
  "evidence_grade",
];
const SEGMENTS = ["variant", "segment_id", "segment", "metric", "median", "p10", "p90", "n"];
const LIFTS = ["metric", "variant", "kind", "median", "p10", "p90", "n", "classification", "paired"];
const RISKS = [
  "section",
  "variant",
  "title",
  "description",
  "probability",
  "probability_value",
  "impact",
  "proximity",
  "proximity_days",
  "recoverability",
  "leading_indicator",
  "mitigation",
];
const RECOMMENDATIONS = ["rank", "text", "expected_effect", "confidence", "basis_section"];
const RESPONSES = [
  "agent_id",
  "agent_index",
  "segment_id",
  "question_id",
  "text",
  "value",
  "values",
  "label",
  "map_confidence",
  "flags",
];
const SUMMARY = ["question_id", "scope", "n", "mean", "top2_box", "distribution"];

export type ExportFile = {
  readonly body: string;
  readonly contentType: string;
  readonly filename: string;
};

const slugify = (text: string, max: number): string =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "") || "report";

function packOf(report: ReportRecord): EvidencePack {
  if (!report.evidencePack) {
    throw new InvalidStateError("This report has no evidence pack.", "no_evidence_pack", report.status);
  }
  return report.evidencePack;
}

function segmentRows(pack: EvidencePack): readonly CsvCell[][] {
  const names = new Map(pack.segments.map((segment) => [segment.id, segment.name]));
  return Object.entries(pack.segmentFinals).flatMap(([letter, segments]) =>
    Object.entries(segments).flatMap(([segmentId, metrics]) =>
      Object.entries(metrics).map(([metric, band]) => [
        letter,
        segmentId,
        names.get(segmentId) ?? segmentId,
        metric,
        band.median,
        band.p10,
        band.p90,
        band.n,
      ]),
    ),
  );
}

/** panel-summary / panel-responses of a panel on one of the report's run groups (FR-EXP-03). */
async function panelCsv(
  repos: Repositories,
  report: ReportRecord,
  table: "panel-summary" | "panel-responses",
  id: string | undefined,
): Promise<string> {
  const parsedId = z.uuid().safeParse(id);
  const interview = parsedId.success ? await repos.interviews.findById(parsedId.data) : null;
  const groups = [report.runGroupId, ...report.compareRunGroupIds];
  if (!interview || interview.kind !== "panel" || !groups.includes(interview.runGroupId)) {
    throw new NotFoundError("Panel");
  }
  if (table === "panel-responses") {
    return toCsv(
      RESPONSES,
      interview.answers.map((a) => [
        a.agentId,
        a.agentIndex,
        a.segmentId,
        a.questionId,
        a.text,
        a.value,
        a.values?.join(";") ?? null,
        a.label,
        a.mapConfidence,
        a.flags.join(";"),
      ]),
    );
  }
  return toCsv(
    SUMMARY,
    Object.entries(interview.results?.questions ?? {}).flatMap(([questionId, result]) =>
      [["overall", result.overall] as const, ...Object.entries(result.bySegment)].map(
        ([scope, stats]) => [
          questionId,
          scope,
          stats.n,
          stats.mean,
          stats.top2Box,
          JSON.stringify(stats.distribution),
        ],
      ),
    ),
  );
}

const predictionsCsv = (report: ReportRecord): string =>
  toCsv(
    PREDICTIONS,
    report.predictions.map((p) => [
      p.metric,
      p.label,
      p.letter,
      p.median,
      p.p10,
      p.p90,
      p.n,
      p.unit,
      p.confidence,
      p.confidenceWord,
      p.basis,
      p.evidenceGrade,
    ]),
  );

const liftsCsv = (report: ReportRecord): string =>
  toCsv(
    LIFTS,
    packOf(report).lifts.map((l) => [
      l.metric,
      l.variant,
      l.kind,
      l.median,
      l.p10,
      l.p90,
      l.n,
      l.classification,
      l.paired,
    ]),
  );

const risksCsv = (report: ReportRecord): string =>
  toCsv(
    RISKS,
    report.sections.flatMap((s) =>
      (s.risks ?? []).map((r) => [
        s.id,
        r.letter,
        r.title,
        r.description,
        r.probability,
        r.probabilityValue,
        r.impact,
        r.proximity,
        r.proximityDays,
        r.recoverability,
        r.leadingIndicator,
        r.mitigation,
      ]),
    ),
  );

const recommendationsCsv = (report: ReportRecord): string =>
  toCsv(
    RECOMMENDATIONS,
    report.sections.flatMap((s) =>
      (s.recommendations ?? []).map((r) => [
        r.rank,
        r.text,
        r.expectedEffect,
        r.confidence,
        r.basisSectionId,
      ]),
    ),
  );

/** Report-only tables; the panel tables (`panel-summary:<id>`, `panel-responses:<id>`) need the repositories. */
const REPORT_TABLES: Readonly<Record<string, (report: ReportRecord) => string>> = {
  predictions: predictionsCsv,
  segments: (report) => toCsv(SEGMENTS, segmentRows(packOf(report))),
  lifts: liftsCsv,
  risks: risksCsv,
  recommendations: recommendationsCsv,
};

async function csvTable(repos: Repositories, report: ReportRecord, table: string): Promise<string> {
  const [name = "", id] = table.split(":");
  if (name === "panel-summary" || name === "panel-responses") {
    return panelCsv(repos, report, name, id);
  }
  const build = Object.hasOwn(REPORT_TABLES, name) ? REPORT_TABLES[name] : undefined;
  if (!build) throw new ValidationError("Unknown export table.", { reason: "unknown_table" });
  return build(report);
}

async function cachedMarkdown(
  repos: Repositories,
  report: ReportRecord,
  question: string,
): Promise<string> {
  if (report.markdown) return report.markdown;
  const markdown = renderReportMarkdown({ report, question });
  await repos.reports.update(report.id, { markdown });
  return markdown;
}

/** R24 - Markdown (cached in reports.markdown, ENGINE section 17.9) or one CSV table; filename `<question-slug-48>-<id-8>` (PD-23). */
export async function exportReport(reportId: string, query: ExportQuery): Promise<ExportFile> {
  const repos = await getRepositories();
  const report = await requireRow(repos.reports.findById(reportId), "Report");
  if (NOT_READY.has(report.status)) {
    throw new InvalidStateError("The report is still being written.", "report_not_ready", report.status);
  }
  const scenario = await requireRow(repos.scenarios.findById(report.scenarioId), "Scenario");
  const base = `${slugify(scenario.question, SLUG_QUESTION_MAX)}-${report.id.slice(0, SHORT_ID_CHARS)}`;
  if (query.format === "md") {
    return {
      body: await cachedMarkdown(repos, report, scenario.question),
      contentType: "text/markdown; charset=utf-8",
      filename: `${base}.md`,
    };
  }
  if (!query.table) {
    throw new ValidationError("Choose a table to export.", { reason: "unknown_table" });
  }
  return {
    body: await csvTable(repos, report, query.table),
    contentType: "text/csv; charset=utf-8",
    filename: `${base}-${slugify(query.table, SLUG_TABLE_MAX)}.csv`,
  };
}
