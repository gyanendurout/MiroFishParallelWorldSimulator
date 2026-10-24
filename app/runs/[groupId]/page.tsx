import type { Metadata } from "next";

import { AppShell } from "@/components/layout/app-shell";
import { RunGroupMonitor } from "@/features/runs/components/run-group-monitor";
// Contract stub (plan §0.3): switch to "@/features/reports/actions" when Lane B T3.3 lands (T4.7.5 at the latest).
import { createReportAction } from "@/features/reports/stub-actions";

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
    <AppShell
      width="wide"
      trail={[
        { label: "Scenarios", href: "/" },
        { label: scenario.title, href: `/scenarios/${scenario.id}?tab=runs` },
        { label: `Run ${data.letter}` },
      ]}
    >
      <RunGroupMonitor key={status.runGroup.id} data={data} writeReport={createReportAction} />
    </AppShell>
  );
}
