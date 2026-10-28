import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { PageShell } from "@/app/_chrome/page-shell";
import { retryReportAction } from "@/features/reports/actions";
import { ReportView } from "@/features/reports/components/report-view";
import type { ReportGroupRef, ReportPageData } from "@/features/reports/page-data";
import { getReportView } from "@/features/reports/queries";
import { templateLabel, toTemplateCardModels } from "@/features/scenarios/template-model";
import { getRepositories } from "@/lib/db/repositories";
import { expandSchedule } from "@/lib/engine";
import { REPORT_TEMPLATE_DEFS, SCENARIO_TEMPLATES } from "@/lib/templates";
import { IdParams } from "@/lib/utils/api";
import { isAppError } from "@/lib/utils/errors";
import { runLetters } from "@/lib/utils/run-letters";
import { scenarioHref } from "@/lib/utils/routes";

type Props = PageProps<"/reports/[id]">;

const MINUTES_PER_DAY = 1_440;
const MINUTES_PER_HOUR = 60;

/** Whole simulated days a schedule spans (the byline's "n days"). */
function daysOf(schedule: Parameters<typeof expandSchedule>[0]): number {
  const last = expandSchedule(schedule).at(-1);
  return last ? Math.ceil((last.startMinute + last.hours * MINUTES_PER_HOUR) / MINUTES_PER_DAY) : 0;
}

async function compose(id: string): Promise<ReportPageData> {
  if (!IdParams.safeParse({ id }).success) notFound();
  const { data } = await getReportView(id);
  const repos = await getRepositories();
  const [scenario, siblings] = await Promise.all([
    repos.scenarios.findById(data.report.scenarioId),
    repos.runGroups.listByScenario(data.report.scenarioId),
  ]);
  if (!scenario) notFound();
  const letters = runLetters(siblings.map((group) => ({ id: group.id, createdAt: group.createdAt.toISOString() })));
  const groups = data.report.runGroupIds.flatMap((groupId) => siblings.filter((group) => group.id === groupId));
  const refs: ReportGroupRef[] = groups.map((group) => ({
    id: group.id,
    label: group.label,
    letter: letters.get(group.id) ?? "?",
    worldId: group.worldId,
    baseSeed: group.baseSeed,
  }));
  const baseline = groups[0];
  const world = baseline ? await repos.worlds.findById(baseline.worldId) : null;
  const template = REPORT_TEMPLATE_DEFS.find((def) => def.id === data.report.template);
  return {
    ...data,
    scenario: { id: scenario.id, title: scenario.title, question: scenario.question },
    templateLabel: template?.label ?? templateLabel(toTemplateCardModels(SCENARIO_TEMPLATES), data.report.template),
    groups: refs,
    agents: world?.stats?.agents ?? world?.targetSize ?? 0,
    days: baseline ? daysOf(baseline.config.schedule) : 0,
  };
}

/** The report page's data (PD-30, PD-31): R23 (report, every chart table, cited posts) plus the scenario and run groups. */
const load = cache(async (id: string): Promise<ReportPageData> => {
  try {
    return await compose(id);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }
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
    <PageShell
      width="report"
      trail={[
        { label: "Scenarios", href: "/" },
        { label: data.scenario.title, href: scenarioHref(data.scenario.id, { tab: "reports" }) },
        { label: "Report" },
      ]}
    >
      <ReportView initial={data} focus={typeof focus === "string" ? focus : null} retry={retryReportAction} />
    </PageShell>
  );
}
