import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import type { RunPageData } from "@/features/runs/page-data";
import {
  expandRunGroup,
  getRunPosts,
  getRunRounds,
  getRunView,
  loadRunGroupSnapshot,
} from "@/features/runs/queries";
import { latestSharesOfVoice, toReplicaRounds, toSentimentHist } from "@/features/runs/rounds-model";
import { PostsQuery, RoundsQuery, RunQuery } from "@/features/runs/schemas";
import { templateLabel, toTemplateCardModels } from "@/features/scenarios/template-model";
import { getRepositories } from "@/lib/db/repositories";
import { IdParams } from "@/lib/utils/api";
import { isAppError } from "@/lib/utils/errors";
import { runLetters } from "@/lib/utils/run-letters";
import { SCENARIO_TEMPLATES } from "@/lib/templates";

const STREAM_PAGE = 50;
const FALLBACK_SUBJECT = "the subject";

async function compose(groupId: string, replica: number): Promise<RunPageData> {
  if (!IdParams.safeParse({ id: groupId }).success) notFound();
  const repos = await getRepositories();
  const snapshot = await loadRunGroupSnapshot(groupId);
  const [status, scenario, world, siblings] = await Promise.all([
    expandRunGroup(snapshot),
    repos.scenarios.findById(snapshot.group.scenarioId),
    repos.worlds.findById(snapshot.group.worldId),
    repos.runGroups.listByScenario(snapshot.group.scenarioId),
  ]);
  if (!scenario) notFound();
  const runs = snapshot.runs.toSorted((a, b) => a.replicaIndex - b.replicaIndex);
  const selectedRun = runs[Math.min(Math.max(0, replica), runs.length - 1)];
  if (!selectedRun) notFound();
  const subjectName = world?.spec?.subject.name ?? FALLBACK_SUBJECT;
  const [selected, posts, rounds] = await Promise.all([
    getRunView(selectedRun.id, RunQuery.parse({})),
    getRunPosts(selectedRun.id, PostsQuery.parse({ limit: STREAM_PAGE })),
    Promise.all(runs.map((run) => getRunRounds(run.id, RoundsQuery.parse({ segments: "0" })))),
  ]);
  const selectedRounds = rounds[runs.indexOf(selectedRun)]?.rounds ?? [];
  return {
    status,
    scenario: {
      id: scenario.id,
      title: scenario.title,
      question: scenario.question,
      templateLabel: templateLabel(toTemplateCardModels(SCENARIO_TEMPLATES), scenario.template),
      subjectName,
      reportTemplate: scenario.settings.defaultReportTemplate,
    },
    letter: runLetters(siblings.map((g) => ({ id: g.id, createdAt: g.createdAt.toISOString() }))).get(groupId) ?? "?",
    segments: status.segments,
    agents: world?.stats?.agents ?? world?.targetSize ?? 0,
    selected: selected.data,
    posts,
    replicaRounds: runs.map((run, index) => toReplicaRounds(run, rounds[index]?.rounds ?? [])),
    sentimentHist: toSentimentHist(selectedRounds),
    sharesOfVoice: latestSharesOfVoice(selectedRounds, subjectName),
  };
}

/** The run page's data (PD-30), composed from the R16/R19/R20/R21 queries; a missing group is a 404. */
export const loadRunPage = cache(async (groupId: string, replica: number): Promise<RunPageData> => {
  try {
    return await compose(groupId, replica);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }
});

/** `?replica=` as an integer index (the loader clamps it to the group's replicas). */
export function replicaParam(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const index = Number(raw);
  return Number.isInteger(index) && index >= 0 ? index : 0;
}
