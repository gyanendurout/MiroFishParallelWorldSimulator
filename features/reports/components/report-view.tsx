"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";

import { notify } from "@/components/shared/notify";
import { usePolledResource } from "@/components/shared/use-polled-resource";
import { cn } from "@/lib/utils";
import type { ApiResult } from "@/lib/utils/api";

import type { ReportPageData, ReportViewDto } from "../page-data";
import { toChartSources } from "../chart-data";
import { bylineOf, reportOutline } from "../report-model";
import { dekOf, figureStarts, isFinished, isWritten, primaryMetricOf, segmentSlotsOf } from "../report-view-model";
import { AuditAccordion } from "./audit-accordion";
import { AuditRail } from "./audit-rail";
import { ComparisonBlock } from "./comparison-block";
import { ComparisonHeader } from "./comparison-header";
import { ExportMenu } from "./export-menu";
import { ReportHeader } from "./report-header";
import { ReportSectionView, type SectionContext } from "./report-section";
import { ReportToc } from "./report-toc";
import { useRailPreference } from "./use-rail-preference";

const FALLBACK_COST = 0;

export type RetryReport = (reportId: string, sectionIds?: readonly string[]) => Promise<ApiResult<{ report: { id: string } }>>;
type ReportViewProps = Readonly<{ initial: ReportPageData; focus: string | null; retry: RetryReport }>;

/** R23 polled while the report is being written; the page's only client state besides the audit rail preference. */
export function ReportView({ initial, focus, retry }: ReportViewProps) {
  const router = useRouter();
  const { data: live } = usePolledResource<ReportViewDto>({
    url: `/api/reports/${initial.report.id}`,
    fallbackData: { report: initial.report, series: initial.series, citedPosts: initial.citedPosts, segments: initial.segments },
    isTerminal: (data) => isFinished(data.report.status),
    versionOf: (data) => `${data.report.status}:${data.report.sections.map((section) => `${section.status}${section.attempts}`).join(",")}`,
  });
  const { report, citedPosts, segments } = live;
  const sources = useMemo(() => toChartSources(live.series), [live.series]);
  const startedFinished = useRef(isFinished(initial.report.status));
  useEffect(() => {
    if (isFinished(report.status) && !startedFinished.current) {
      startedFinished.current = true;
      router.refresh(); // lifts and panels load server-side once the report is written
    }
  }, [report.status, router]);
  const [railOpen, setRailOpen] = useRailPreference();
  const outline = useMemo(() => reportOutline(report.template, report.sections), [report.template, report.sections]);
  const comparison = initial.groups.length >= 2;
  const written = isWritten(report.status);
  const primaryMetric = primaryMetricOf({ ...initial, report, series: live.series });
  const letters = initial.groups.map((group) => group.letter);
  const effectiveFocus = focus && letters.includes(focus) ? focus : (report.verdict?.evaluatedLetter ?? letters[1] ?? null);
  const baseline = initial.groups[0];
  const onRetry = async (sectionId: string) => {
    const entry = outline.find((candidate) => candidate.sectionId === sectionId && candidate.part === "section");
    const result = await retry(report.id, [sectionId]);
    if (result.ok) notify.info(`Retrying §${entry?.number ?? ""} ${entry?.title ?? "section"}.`);
    else notify.error(result.error.message);
  };
  const ctx: SectionContext = {
    report,
    groupId: baseline?.id ?? "",
    outline,
    sources,
    focus: comparison ? effectiveFocus : null,
    segmentSlots: segmentSlotsOf(segments, sources),
    postReplicas: new Map(citedPosts.flatMap((post) => (post.replicaIndex === null ? [] : [[post.id, post.replicaIndex] as const]))),
    replicas: report.audit?.evidence.replicas ?? 0,
    agents: initial.agents,
    marginNotes: !railOpen,
    firstFigure: figureStarts(report, outline, comparison),
    onRetry: (sectionId) => void onRetry(sectionId),
    lead: comparison
      ? {
          sectionId: "executive-summary",
          node: <ComparisonBlock lifts={sources.lifts} groups={initial.groups} reportId={report.id} primaryMetric={primaryMetric} written={written} focus={effectiveFocus} figureNumber={1} />,
        }
      : undefined,
  };
  const byline = bylineOf({ agents: initial.agents, days: initial.days, runs: initial.groups.length, costUsd: report.audit?.cost.totalUsd ?? report.costUsd ?? FALLBACK_COST, createdAt: report.createdAt });
  return (
    <div className="flex flex-col gap-10">
      <ReportHeader
        templateLabel={initial.templateLabel}
        status={report.status}
        question={initial.scenario.question}
        dek={dekOf(report)}
        byline={byline}
        isMock={report.isMock}
        scenarioId={initial.scenario.id}
        exportMenu={<ExportMenu report={report} ready={written} />}
        comparison={comparison ? <ComparisonHeader groups={initial.groups} focus={effectiveFocus} agents={initial.agents} days={initial.days} /> : null}
      />
      <div className={cn("grid gap-10 lg:grid-cols-[13.5rem_minmax(0,1fr)] print:block", railOpen ? "xl:grid-cols-[13.5rem_minmax(0,1fr)_22rem]" : "xl:grid-cols-[13.5rem_minmax(0,1fr)_2.75rem]")}>
        <div className="lg:col-start-1 lg:row-span-2 lg:row-start-1 xl:row-span-1">
          <ReportToc outline={outline} generating={!isFinished(report.status)} />
        </div>
        <div className="lg:col-start-2 lg:row-start-1 xl:col-start-3">
          <AuditRail audit={report.audit} open={railOpen} onOpenChange={setRailOpen} />
        </div>
        <article className="flex min-w-0 flex-col gap-section lg:col-start-2 lg:row-start-2 xl:col-start-2 xl:row-start-1">
          {outline.map((entry) => {
            const section = report.sections.find((candidate) => candidate.id === entry.sectionId);
            return section ? <ReportSectionView key={entry.anchor} entry={entry} section={section} ctx={ctx} /> : null;
          })}
        </article>
      </div>
      <AuditAccordion audit={report.audit} />
    </div>
  );
}
