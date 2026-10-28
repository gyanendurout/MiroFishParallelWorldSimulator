import Link from "next/link";
import type { ReactNode } from "react";

import { EvidenceBadge } from "@/components/shared/evidence-badge";
import { StatusPill, pillForReportStatus, type ReportStatusValue } from "@/components/shared/status-pill";
import { buttonVariants } from "@/components/ui/button-variants";
import { scenarioHref } from "@/lib/utils/routes";

import { MANDATORY_LABEL } from "../export-model";

type ReportHeaderProps = Readonly<{
  templateLabel: string;
  status: ReportStatusValue;
  question: string;
  dek: string | null;
  byline: string;
  isMock: boolean;
  scenarioId: string;
  exportMenu: ReactNode;
  comparison: ReactNode;
}>;

/** UI §5.6 / §11.4 header: kicker + evidence badge, the question as h1, dek, byline, the mandatory label, actions. */
export function ReportHeader(props: ReportHeaderProps) {
  return (
    <header className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="kicker">Report · {props.templateLabel} · Simulated</p>
        <EvidenceBadge />
        <StatusPill live status={pillForReportStatus(props.status)} />
        {props.isMock ? <span className="rounded-full border border-border-strong px-2 py-0.5 text-xs">Mock mode</span> : null}
      </div>
      <h1 className="max-w-[22ch] font-serif text-display-xl text-balance md:max-w-[28ch]">{props.question}</h1>
      {props.dek ? <p className="max-w-measure font-serif text-lead text-pretty text-ink-2">{props.dek}</p> : null}
      <p className="readout text-sm text-muted-foreground">{props.byline}</p>
      <p className="max-w-measure font-serif text-ink-2 italic">{MANDATORY_LABEL}</p>
      {props.comparison}
      <div className="flex flex-wrap items-center gap-2" data-print="hide">
        {props.exportMenu}
        <Link href={scenarioHref(props.scenarioId, { tab: "reports", compare: "1" })} className={buttonVariants({ variant: "secondary" })}>
          Compare runs
        </Link>
      </div>
    </header>
  );
}
