import "server-only";

import {
  getRepositories,
  requireRow,
  type InterviewRecord,
  type Repositories,
} from "@/lib/db/repositories";
import {
  toAgentSummaryDto,
  type ChatInterviewDto,
  type InterviewDto,
  type PanelInterviewDto,
} from "@/lib/engine/schemas/dto";
import { payloadVersion, weakEtag } from "@/lib/utils/etag";
import { toIso } from "@/lib/utils/iso";

import type { InterviewQuery } from "./schemas";

async function chatDto(repos: Repositories, row: InterviewRecord): Promise<ChatInterviewDto> {
  const agent = await requireRow(
    row.agentId ? repos.agents.findById(row.agentId) : Promise.resolve(null),
    "Agent",
  );
  return {
    kind: "chat",
    id: row.id,
    status: row.status,
    title: row.title,
    runGroupId: row.runGroupId,
    runId: row.runId,
    agent: toAgentSummaryDto(agent),
    transcript: row.transcript,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

function panelDto(row: InterviewRecord, withAnswers: boolean): PanelInterviewDto {
  const total = row.agentIds.length * (row.panel?.questions.length ?? 0);
  const base = {
    kind: "panel" as const,
    id: row.id,
    status: row.status,
    title: row.title,
    runGroupId: row.runGroupId,
    runId: row.runId,
    panel: row.panel,
    progress: { answered: Math.min(row.answers.length, total), total },
    results: row.results,
    error: row.error,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
  return withAnswers ? { ...base, answers: row.answers } : base;
}

/** R28 - chat transcript or panel progress/results; `include=answers` adds every PanelAnswerRecord (FR-EXP-03). */
export async function getInterviewView(
  interviewId: string,
  query: InterviewQuery,
): Promise<{ readonly data: { readonly interview: InterviewDto }; readonly etag: string }> {
  const repos = await getRepositories();
  const row = await requireRow(repos.interviews.findById(interviewId), "Interview");
  const interview =
    row.kind === "chat" ? await chatDto(repos, row) : panelDto(row, query.include === "answers");
  const data = { interview };
  return { data, etag: weakEtag({ updatedAt: row.updatedAt, version: payloadVersion(data) }) };
}
