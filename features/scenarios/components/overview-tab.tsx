import Link from "next/link";

import { SegmentBar, type SegmentSlice } from "@/components/charts/segment-bar";
import { buttonVariants } from "@/components/ui/button-variants";
import { formatDate } from "@/lib/utils/format";
import { reportHref } from "@/lib/utils/routes";

import { pipeline, primaryAction, toHubState, type HubState } from "../hub-model";
import type { ScenarioHubDto } from "../queries";
import { PipelineChecklist } from "./pipeline-checklist";
import { RecentRuns } from "./recent-runs";

const NEXT_COPY: Readonly<Record<string, string>> = {
  "Add seeds": "Add the material your world should know: a brief, a thread, a price sheet.",
  "Extract knowledge": "Read your seeds into a map of who and what this world knows.",
  "Retry extraction": "Reading your seeds failed. Try again, or change the seeds first.",
  "Re-extract": "Your seeds changed since the last extraction. Read them again.",
  "Build world": "Turn the knowledge into a population of simulated people, ready in about 2 minutes.",
  "Retry build": "The world didn’t finish building. Try again.",
  "Start run": "Let the world talk for about a week of simulated time and measure what changes.",
};

function NextStepCard({ hub }: Readonly<{ hub: HubState }>) {
  const action = primaryAction(hub);
  if (!action) {
    return (
      <div className="flex flex-col gap-2 border-l-3 border-world bg-world-wash px-5 py-4">
        <p className="kicker">In progress</p>
        <p className="font-serif text-display-sm">Working on it…</p>
        <p className="text-muted-foreground">This page updates by itself.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 border-l-3 border-primary bg-signal-wash px-5 py-4">
      <p className="kicker">Next step</p>
      <p className="font-serif text-display-sm">{action.label}</p>
      <p className="max-w-[60ch] text-muted-foreground">{NEXT_COPY[action.label] ?? ""}</p>
    </div>
  );
}

function LatestReportCard({ report }: Readonly<{ report: ScenarioHubDto["reports"][number] }>) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5 shadow-sheet">
      <p className="kicker">Latest report · {formatDate(report.createdAt)}</p>
      <p className="font-serif text-display-sm">{report.title}</p>
      <div>
        <Link href={reportHref(report.id)} className={buttonVariants({ variant: "secondary" })}>
          Open report
        </Link>
      </div>
    </div>
  );
}

type OverviewTabProps = Readonly<{ hub: ScenarioHubDto; segments?: readonly SegmentSlice[] }>;

/** UI §6.3 Overview: 8/4 composition at ≥ 1280 (report or next step + pipeline), then segments and recent runs. */
export function OverviewTab({ hub, segments }: OverviewTabProps) {
  const state = toHubState(hub);
  const report = hub.reports
    .filter((r) => r.status === "ready")
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const action = primaryAction(state);
  const activeId =
    state.status === "ingesting" ? "knowledge" : state.world?.status === "building" ? "world" : null;
  return (
    <div className="flex flex-col gap-section">
      <div className="grid gap-8 xl:grid-cols-12">
        <div className="xl:col-span-8">
          {report ? <LatestReportCard report={report} /> : <NextStepCard hub={state} />}
        </div>
        <div className="xl:col-span-4">
          <PipelineChecklist
            steps={pipeline(state)}
            activeId={activeId}
            next={report && action ? action.label : null}
          />
        </div>
      </div>
      {segments?.length ? (
        <section aria-labelledby="segments-heading" className="flex flex-col gap-3">
          <h2 id="segments-heading" className="kicker">
            Population
          </h2>
          <SegmentBar segments={segments} />
        </section>
      ) : null}
      <RecentRuns groups={hub.runGroups} />
    </div>
  );
}
