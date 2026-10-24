"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { ReplicaSwitcher, type ReplicaDot } from "@/components/shared/replica-switcher";

import type { InterviewDto, InterviewWorkspace } from "../contract-stub";
import { interviewHref, type InterviewParams } from "../url-state";
import { AgentPicker } from "./agent-picker";
import { InterviewChat } from "./interview-chat";
import { InterviewTabs } from "./interview-tabs";
import { PanelWorkspace } from "./panel-workspace";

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
  const [restarts, setRestarts] = useState(0);
  // After a limit restart the interview named in the URL is the old one until the new id arrives: ignore it.
  const [ignoredId, setIgnoredId] = useState<string | null>(null);
  const go = (next: InterviewParams) => router.replace(interviewHref(workspace.groupId, next), { scroll: false });
  const chatInterview = interview?.kind === "chat" && interview.id !== ignoredId ? interview : null;
  const agentId = params.agent ?? chatInterview?.agentId ?? null;
  const agent = workspace.agents.find((candidate) => candidate.id === agentId);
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
            selectedId={agent?.id ?? null}
            onSelect={(id) => go({ ...params, agent: id, interview: null })}
            className={agent ? "hidden lg:flex" : undefined}
          />
          {agent ? (
            <InterviewChat
              key={`${params.replica}:${agent.id}:${restarts}`}
              runGroupId={workspace.groupId}
              replicaIndex={params.replica}
              started={started}
              agent={agent}
              segment={workspace.segments.find((segment) => segment.id === agent.segmentId)}
              interviewId={chatInterview && chatInterview.agentId === agent.id ? chatInterview.id : null}
              transcript={chatInterview && chatInterview.agentId === agent.id ? chatInterview.transcript : []}
              variables={workspace.variables}
              backHref={interviewHref(workspace.groupId, { ...params, agent: null, interview: null })}
              onInterview={(id) => go({ ...params, agent: agent.id, interview: id })}
              onRestart={() => {
                setRestarts((count) => count + 1);
                setIgnoredId(params.interview);
                go({ ...params, interview: null });
              }}
            />
          ) : (
            <EmptyState
              title="Pick an agent to interview."
              body="Their answers draw on everything they saw and said in this run."
            />
          )}
        </div>
      ) : (
        <PanelWorkspace
          key={params.replica}
          workspace={workspace}
          replicaIndex={params.replica}
          started={started}
          interview={interview}
          panelId={params.panel}
          onOpen={(panel) => go({ ...params, tab: "panel", panel })}
        />
      )}
    </div>
  );
}
