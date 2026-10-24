"use client";

import { useRouter } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { ReplicaSwitcher, type ReplicaDot } from "@/components/shared/replica-switcher";

import type { InterviewDto, InterviewWorkspace } from "../contract-stub";
import { interviewHref, type InterviewParams } from "../url-state";
import { AgentPicker } from "./agent-picker";
import { InterviewTabs } from "./interview-tabs";

type InterviewShellProps = Readonly<{
  workspace: InterviewWorkspace;
  params: InterviewParams;
  interview: InterviewDto | null;
}>;

const SILENT_NOTE = "Silent: interviews never change agents or the run.";

const dotFor = (workspace: InterviewWorkspace) => (index: number): ReplicaDot =>
  (workspace.replicas.find((replica) => replica.index === index)?.currentRound ?? 0) > 0 ? "done" : "waiting";

/** UI §6.6 / §11.6: replica selector + silent note, the two modes as URL tabs, then the open mode. */
export function InterviewShell({ workspace, params, interview }: InterviewShellProps) {
  const router = useRouter();
  const go = (next: InterviewParams) => router.replace(interviewHref(workspace.groupId, next), { scroll: false });
  const started = (workspace.replicas.find((replica) => replica.index === params.replica)?.currentRound ?? 0) > 0;
  return (
    <div className="flex flex-col gap-stack">
      <PageHeader
        kicker={<span className="readout text-xs tracking-wide text-muted-foreground uppercase">Interviews · Run {workspace.label}</span>}
        title={`Ask the agents of ${workspace.scenarioTitle}`}
        dek={SILENT_NOTE}
        actions={
          <ReplicaSwitcher
            count={workspace.replicas.length}
            value={params.replica}
            onChange={(replica) => go({ ...params, replica, agent: null, interview: null, panel: null })}
            dotFor={dotFor(workspace)}
          />
        }
      />
      <InterviewTabs groupId={workspace.groupId} params={params} />
      {started ? null : (
        <Callout variant="limitation" title={`Replica ${params.replica + 1} has not started yet`}>
          Interviews need a replica that has played at least one round. Choose another replica.
        </Callout>
      )}
      {workspace.unavailable ? (
        <EmptyState title="Agents aren’t listed for this run yet." body={workspace.unavailable} />
      ) : params.tab === "chat" ? (
        <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <AgentPicker
            agents={workspace.agents}
            segments={workspace.segments}
            selectedId={params.agent}
            onSelect={(agent) => go({ ...params, agent, interview: null })}
            className={params.agent ? "hidden lg:flex" : undefined}
          />
          <EmptyState
            title="Pick an agent to interview."
            body="Their answers draw on everything they saw and said in this run."
          />
        </div>
      ) : (
        <p>{interview ? interview.id : "Panel"}</p>
      )}
    </div>
  );
}
