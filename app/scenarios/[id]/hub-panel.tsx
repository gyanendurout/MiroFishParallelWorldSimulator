import { KnowledgeTab } from "@/features/knowledge/components/knowledge-tab";
import { InterviewsTab, type InterviewRow } from "@/features/interviews/components/interviews-tab";
import { currentWorld } from "@/features/scenarios/hub-model";
import type { HubTab } from "@/features/scenarios/hub-tabs-model";
import { OverviewTab } from "@/features/scenarios/components/overview-tab";
import type { ScenarioHubDto } from "@/features/scenarios/queries";
import { CompareRunsDialog } from "@/features/reports/components/compare-runs-dialog";
import { ReportsTab } from "@/features/reports/components/reports-tab";
// Contract stub (plan §0.3): switch to "@/features/reports/actions" when Lane B T3.3 lands (T4.7.5 at the latest).
import { createReportAction } from "@/features/reports/stub-actions";
import { RunsTab } from "@/features/runs/components/runs-tab";
import { RunSetupPanel } from "./run-setup-panel";
import { WorldPanel } from "./world-panel";
import { loadKnowledgeState, loadWorldPage, worldVersionsOf } from "./load";
import type { SegmentSlice } from "@/components/charts/segment-bar";
import { assignColorSlots } from "@/features/worlds/view-models";
import { REPORT_TEMPLATE_DEFS } from "@/lib/templates";
import { runLetters } from "@/lib/utils/run-letters";
import { WorldVersionMenu } from "@/features/worlds/components/world-version-menu";

type HubPanelProps = Readonly<{
  tab: HubTab;
  hub: ScenarioHubDto;
  worldParam: string | undefined;
}>;

/** The current world's segments for the Overview bar; none until the worlds page exists (contract stub). */
async function overviewSegments(hub: ScenarioHubDto): Promise<SegmentSlice[]> {
  const world = currentWorld(hub.worlds);
  const page = world?.status === "ready" ? await loadWorldPage(world.id) : null;
  if (!page) return [];
  const slots = assignColorSlots(page.segments.map((s) => ({ id: s.id, share: s.share, colorSlot: s.colorSlot })));
  return page.segments.map((s) => ({
    id: s.id,
    name: s.name,
    share: s.share,
    agents: s.sampledCount,
    slot: slots[s.id] ?? 1,
  }));
}

function newestCompleted(hub: ScenarioHubDto): string | null {
  return (
    hub.runGroups
      .filter((group) => group.status === "completed" || group.status === "completed_partial")
      .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.id ?? null
  );
}

function reportCards(hub: ScenarioHubDto) {
  const letters = runLetters(hub.runGroups);
  const labels = new Map(REPORT_TEMPLATE_DEFS.map((t) => [t.id, t.label]));
  return hub.reports.map((report) => ({
    id: report.id,
    title: report.title,
    templateLabel: labels.get(report.template) ?? report.template,
    status: report.status,
    createdAt: report.createdAt,
    letters: report.runGroupIds.map((id) => letters.get(id) ?? "?"),
  }));
}

function interviewRows(hub: ScenarioHubDto): InterviewRow[] {
  return hub.interviews.map((item) => ({
    id: item.id,
    kind: item.kind,
    title: item.title,
    status: item.status,
    runGroupId: item.runGroupId,
    createdAt: item.createdAt,
  }));
}

/** The open tab's content (Server Component): each tab loads only its own extra data. */
export async function HubPanel({ tab, hub, worldParam }: HubPanelProps) {
  const interviewGroupId = newestCompleted(hub);
  switch (tab) {
    case "overview":
      return <OverviewTab hub={hub} segments={await overviewSegments(hub)} />;
    case "knowledge": {
      const seedTitles = Object.fromEntries(hub.seeds.map((seed) => [seed.id, seed.title]));
      return (
        <KnowledgeTab scenarioId={hub.scenario.id} state={await loadKnowledgeState(hub)} seedTitles={seedTitles} />
      );
    }
    case "world":
      return <WorldPanel hub={hub} worldParam={worldParam} interviewGroupId={interviewGroupId} />;
    case "runs": {
      const world = currentWorld(hub.worlds);
      const versions = worldVersionsOf(hub);
      return (
        <>
          <RunsTab
            scenarioId={hub.scenario.id}
            groups={hub.runGroups}
            worldVersions={Object.fromEntries(hub.worlds.map((w) => [w.id, w.version]))}
            canStart={world?.status === "ready"}
            worldHeader={
              world && versions.length ? (
                <WorldVersionMenu scenarioId={hub.scenario.id} versions={versions} currentId={world.id} tab="runs" />
              ) : null
            }
          />
          {world?.status === "ready" ? <RunSetupPanel hub={hub} world={world} /> : null}
        </>
      );
    }
    case "reports": {
      const letters = runLetters(hub.runGroups);
      const completed = hub.runGroups
        .filter((g) => g.status === "completed" || g.status === "completed_partial")
        .map((g) => ({ id: g.id, letter: letters.get(g.id) ?? "?", label: g.label }));
      return (
        <ReportsTab
          reports={reportCards(hub)}
          compare={
            <CompareRunsDialog
              groups={completed}
              templates={REPORT_TEMPLATE_DEFS.map((t) => ({ id: t.id, label: t.label }))}
              defaultTemplate={hub.scenario.settings.defaultReportTemplate}
              createReport={createReportAction}
            />
          }
        />
      );
    }
    case "interviews":
      return <InterviewsTab interviews={interviewRows(hub)} interviewGroupId={interviewGroupId} />;
  }
}
