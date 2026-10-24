"use client";

import { useState } from "react";

import { EmptyState } from "@/components/shared/empty-state";

import type { InterviewDto, InterviewWorkspace, PanelQuestion } from "../contract-stub";
import { usePanelStatus } from "../hooks";
import { toDraft, type QuestionDraft } from "../panel-model";
import { PanelBuilder } from "./panel-builder";
import { PanelProgress } from "./panel-progress";

type PanelWorkspaceProps = Readonly<{
  workspace: InterviewWorkspace;
  replicaIndex: number;
  started: boolean;
  /** The `?panel=` interview, when the URL names one. */
  interview: InterviewDto | null;
  panelId: string | null;
  onOpen: (panelId: string | null) => void;
}>;

type OpenPanelProps = Readonly<{
  panel: Extract<InterviewDto, { kind: "panel" }>;
  onOpen: (panelId: string | null) => void;
  onEdit: (questions: readonly QuestionDraft[]) => void;
}>;

function OpenPanel({ panel, onOpen }: OpenPanelProps) {
  const { data } = usePanelStatus(panel.id, panel);
  return <PanelProgress panel={data.interview} onRetried={onOpen} />;
}

const toDrafts = (questions: readonly PanelQuestion[]): QuestionDraft[] => questions.map(toDraft);

/** Builder when no panel is open; progress (and, from 4.6.6, results) when `?panel=` names one. */
export function PanelWorkspace({ workspace, replicaIndex, started, interview, panelId, onOpen }: PanelWorkspaceProps) {
  const [draft, setDraft] = useState<readonly QuestionDraft[] | null>(null);
  const panel = interview?.kind === "panel" ? interview : null;
  const open = (id: string | null) => {
    if (id) setDraft(null);
    onOpen(id);
  };
  if (panelId && !panel) {
    return <EmptyState title="That panel isn’t available." body="It may belong to another run, or panels can’t be read yet." />;
  }
  if (panel && draft === null) {
    return (
      <OpenPanel
        key={panel.id}
        panel={panel}
        onOpen={open}
        onEdit={(questions) => {
          setDraft(questions);
          open(null);
        }}
      />
    );
  }
  return (
    <PanelBuilder
      runGroupId={workspace.groupId}
      replicaIndex={replicaIndex}
      started={started}
      segments={workspace.segments}
      initialQuestions={draft ?? (panel ? toDrafts(panel.panel.questions) : [])}
      onCreated={open}
    />
  );
}
