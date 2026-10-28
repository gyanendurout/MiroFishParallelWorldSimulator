import type { Metadata } from "next";

import { PageShell } from "@/app/_chrome/page-shell";
import { InterviewShell } from "@/features/interviews/components/interview-shell";
import { parseParams } from "@/features/interviews/url-state";
import { scenarioHref } from "@/lib/utils/routes";

import { loadInterview, loadWorkspace } from "./load";

type Props = PageProps<"/runs/[groupId]/interview">;

export const metadata: Metadata = { title: "Interviews" };

/** UI §6.6: chat with one agent or survey a panel, against one replica of a finished run group. */
export default async function InterviewPage({ params, searchParams }: Props) {
  const { groupId } = await params;
  const query = await searchParams;
  const workspace = await loadWorkspace(groupId);
  const state = parseParams(query, workspace.replicas.length);
  const interview = await loadInterview(state.tab === "chat" ? state.interview : state.panel, groupId);
  return (
    <PageShell
      width="wide"
      trail={[
        { label: "Scenarios", href: "/" },
        { label: workspace.scenarioTitle, href: scenarioHref(workspace.scenarioId) },
        { label: `Run ${workspace.label}` },
        { label: "Interviews" },
      ]}
    >
      <InterviewShell workspace={workspace} params={state} interview={interview} />
    </PageShell>
  );
}
