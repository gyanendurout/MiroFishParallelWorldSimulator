import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { AppShell } from "@/components/layout/app-shell";
// Contract stub (plan §0.3): switch to "@/features/reports/actions" when Lane B T3.3 lands (T4.7.5 at the latest).
import { retryReportAction } from "@/features/reports/stub-actions";
import { ReportView } from "@/features/reports/components/report-view";
import type { ReportPageData } from "@/features/reports/contract-stub";
import { reportFixture } from "@/features/reports/fixtures";
import { getEnv } from "@/lib/config/env";

type Props = PageProps<"/reports/[id]">;
const FIXTURE_PREFIX = "fx-";

/**
 * The report page's data (PD-30, PD-31). Contract stub: `getReportView` and `exportReport` (Lane B T3.3) are not on
 * main, so only `fx-` fixtures resolve (USE_FIXTURES); anything else is a 404. The real loader composes R23 (report
 * and `series`, every chart table included), the scenario hub and the run groups.
 */
const load = cache(async (id: string): Promise<ReportPageData> => {
  const fixture = getEnv().USE_FIXTURES && id.startsWith(FIXTURE_PREFIX) ? reportFixture(id) : null;
  if (!fixture) notFound();
  return fixture;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await load((await params).id);
  return { title: data.report.title };
}

/** UI §5.6 / §11.4 editorial report. */
export default async function ReportPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { focus } = await searchParams;
  const data = await load(id);
  return (
    <AppShell
      width="report"
      trail={[
        { label: "Scenarios", href: "/" },
        { label: data.scenario.title, href: `/scenarios/${data.scenario.id}?tab=reports` },
        { label: "Report" },
      ]}
    >
      <ReportView initial={data} focus={typeof focus === "string" ? focus : null} retry={retryReportAction} />
    </AppShell>
  );
}
