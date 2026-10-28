import Link from "next/link";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { StatusPill, pillForReportStatus, type ReportStatusValue } from "@/components/shared/status-pill";
import { formatDate } from "@/lib/utils/format";
import { reportHref } from "@/lib/utils/routes";

export type ReportCard = Readonly<{
  id: string;
  title: string;
  templateLabel: string;
  status: ReportStatusValue;
  createdAt: string;
  /** Run letters this report covers ("A", "B"). */
  letters: readonly string[];
}>;

type ReportsTabProps = Readonly<{ reports: readonly ReportCard[]; compare: ReactNode }>;

/** UI §6.3 Reports: cards linking to /reports/[id] plus Compare runs (slot, PD-35). */
export function ReportsTab({ reports, compare }: ReportsTabProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-end">{compare}</div>
      {reports.length === 0 ? (
        <EmptyState title="No reports yet." body="Reports appear after a run completes." />
      ) : (
        <ul className="grid gap-6 md:grid-cols-2">
          {reports
            .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map((report) => (
              <li key={report.id} className="relative flex flex-col gap-2 rounded-lg border border-border bg-card p-5 shadow-sheet transition-shadow duration-(--dur-2) hover:shadow-lift">
                <p className="kicker">{report.templateLabel}</p>
                <h3 className="font-serif text-display-sm">
                  <Link href={reportHref(report.id)} className="after:absolute after:inset-0">
                    {report.title}
                  </Link>
                </h3>
                <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <StatusPill status={pillForReportStatus(report.status)} />
                  <span className="readout">
                    {formatDate(report.createdAt)}
                    {report.letters.length ? ` · Run ${report.letters.join(" vs ")}` : ""}
                  </span>
                </p>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
