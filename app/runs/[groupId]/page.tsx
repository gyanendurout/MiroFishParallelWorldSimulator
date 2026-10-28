import type { Metadata } from "next";

import { PageShell } from "@/app/_chrome/page-shell";
import { RunGroupMonitor } from "@/features/runs/components/run-group-monitor";
import { createReportAction } from "@/features/reports/actions";
import { scenarioHref } from "@/lib/utils/routes";

import { loadRunPage, replicaParam } from "./load";

type Props = PageProps<"/runs/[groupId]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { groupId } = await params;
  const data = await loadRunPage(groupId, 0);
  return { title: `Run ${data.letter} · ${data.status.runGroup.label}` };
}

/** UI §6.4 live run group: the simulated world in an observatory window. */
export default async function RunGroupPage({ params, searchParams }: Props) {
  const { groupId } = await params;
  const query = await searchParams;
  const data = await loadRunPage(groupId, replicaParam(query.replica));
  const { scenario, status } = data;
  return (
    <PageShell
      width="wide"
      trail={[
        { label: "Scenarios", href: "/" },
        { label: scenario.title, href: scenarioHref(scenario.id, { tab: "runs" }) },
        { label: `Run ${data.letter}` },
      ]}
    >
      <RunGroupMonitor key={status.runGroup.id} data={data} writeReport={createReportAction} />
    </PageShell>
  );
}
