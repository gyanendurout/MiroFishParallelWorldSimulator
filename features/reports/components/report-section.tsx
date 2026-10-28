"use client";

import { Fragment } from "react";

import { ErrorState } from "@/components/shared/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import type { ReportSection as Section } from "@/lib/engine/schemas/report";

import { linkCitations, uncitedQuotes } from "../citations";
import type { ChartSources } from "../chart-data";
import type { ReportDto } from "../page-data";
import type { OutlineEntry } from "../report-model";
import { ChangeOurMind } from "./change-our-mind";
import { ChartSpecRenderer } from "./chart-spec-renderer";
import { ComplianceGate } from "./compliance-gate";
import { PredictionTable } from "./prediction-table";
import { QuoteCard } from "./quote-card";
import { RecommendationList } from "./recommendation-list";
import { ReportMarkdown } from "./report-markdown";
import { RiskRegister } from "./risk-register";
import { Sidenotes } from "./sidenotes";
import { VerdictBanner } from "./verdict-banner";

const MAX_CHARTS = 2;
const SKELETON_LINES = 4;

export type SectionContext = Readonly<{
  report: ReportDto;
  groupId: string;
  /** Replica of each cited post (R23 `citedPosts`), so a source link opens the right replica. */
  postReplicas: ReadonlyMap<string, number>;
  outline: readonly OutlineEntry[];
  sources: ChartSources;
  focus: string | null;
  segmentSlots: ReadonlyMap<string, number>;
  replicas: number;
  agents: number;
  marginNotes: boolean;
  firstFigure: ReadonlyMap<string, number>;
  onRetry: (sectionId: string) => void;
  /** Rendered at the top of the section with this id (the comparison table in comparison mode). */
  lead?: Readonly<{ sectionId: string; node: React.ReactNode }>;
}>;

type SectionProps = Readonly<{ entry: OutlineEntry; section: Section; ctx: SectionContext }>;

function Pending() {
  return (
    <div className="flex max-w-measure flex-col gap-3" aria-hidden>
      {Array.from({ length: SKELETON_LINES }, (_, i) => (
        <Skeleton key={i} className={i === SKELETON_LINES - 1 ? "h-5 w-2/3" : "h-5 w-full"} />
      ))}
    </div>
  );
}

function titleOf(entry: OutlineEntry): string {
  return entry.title;
}

function DerivedBody({ entry, ctx }: { readonly entry: OutlineEntry; readonly ctx: SectionContext }) {
  const risks = ctx.report.sections.find((section) => section.id === "risks");
  const verdict = ctx.report.verdict ?? ctx.report.sections.find((section) => section.verdict)?.verdict ?? null;
  if (entry.part === "compliance") return <ComplianceGate conditions={risks?.complianceConditions ?? []} />;
  return verdict ? <ChangeOurMind items={verdict.whatWouldChangeOurMind} /> : null;
}

function Extras({ section, ctx }: { readonly section: Section; readonly ctx: SectionContext }) {
  const anchors = new Map(ctx.outline.flatMap((entry) => (entry.part === "section" ? [[`§${entry.number}`, entry.anchor] as const] : [])));
  return (
    <>
      {section.id === "predictions" ? <PredictionTable report={ctx.report} replicas={ctx.replicas} agents={ctx.agents} anchors={anchors} /> : null}
      {section.risks?.length ? <RiskRegister risks={section.risks} reportId={ctx.report.id} /> : null}
      {section.recommendations?.length ? <RecommendationList items={section.recommendations} outline={ctx.outline} /> : null}
    </>
  );
}

function OkBody({ section, ctx }: { readonly section: Section; readonly ctx: SectionContext }) {
  const { markdown, notes } = linkCitations(section.bodyMd, section.evidence);
  const quotes = uncitedQuotes(section.bodyMd, section.evidence);
  const first = ctx.firstFigure.get(section.id) ?? 1;
  return (
    <>
      {section.verdict ? <VerdictBanner verdict={section.verdict} reportId={ctx.report.id} changeAnchor="s-verdict-pivot" /> : null}
      {ctx.lead?.sectionId === section.id ? ctx.lead.node : null}
      <ReportMarkdown markdown={markdown} notes={notes} groupId={ctx.groupId} replicas={ctx.postReplicas} />
      <Extras section={section} ctx={ctx} />
      {section.charts.slice(0, MAX_CHARTS).map((spec, index) => (
        <div key={spec.id} className="my-8">
          <ChartSpecRenderer spec={spec} sources={ctx.sources} reportId={ctx.report.id} figureNumber={first + index} focus={ctx.focus} segmentSlots={ctx.segmentSlots} />
        </div>
      ))}
      {quotes.map((quote, index) => (
        <Fragment key={quote.ref}>
          <QuoteCard quote={quote.quote} postId={quote.postId} groupId={ctx.groupId} replica={ctx.postReplicas.get(quote.postId)} variant={index === 0 ? "pull" : "inline"} />
        </Fragment>
      ))}
      <Sidenotes notes={notes} groupId={ctx.groupId} asMargin={ctx.marginNotes} replicas={ctx.postReplicas} />
    </>
  );
}

/** One report section: hanging § number, serif heading, body by status (skeleton, retryable failure, or the written section). */
export function ReportSectionView({ entry, section, ctx }: SectionProps) {
  const headingId = `${entry.anchor}-heading`;
  return (
    <section id={entry.anchor} aria-labelledby={headingId} className="relative max-w-measure scroll-mt-24 space-y-6 xl:max-w-none">
      <h2 className="relative font-serif text-display-md text-balance">
        {/* One number: inline before the title, hung in the left margin from 1280 px */}
        <span aria-hidden className="readout mr-2 text-sm font-normal text-muted-foreground xl:absolute xl:top-2 xl:right-full xl:mr-3">§{entry.number}</span>
        <span id={headingId}>{titleOf(entry)}</span>
      </h2>
      <div className="relative max-w-measure">
        {entry.part !== "section" ? <DerivedBody entry={entry} ctx={ctx} /> : null}
        {entry.part === "section" && (section.status === "pending" || section.status === "writing") ? <Pending /> : null}
        {entry.part === "section" && section.status === "failed" ? (
          <ErrorState
            title="This section could not be written."
            body="The rest of the report is unaffected. Retry rewrites only this section."
            onRetry={() => ctx.onRetry(section.id)}
            retryLabel="Retry section"
          />
        ) : null}
        {entry.part === "section" && section.status === "ok" ? <OkBody section={section} ctx={ctx} /> : null}
      </div>
    </section>
  );
}
