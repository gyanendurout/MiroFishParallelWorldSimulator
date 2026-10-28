import "server-only";

import { notFound } from "next/navigation";

import { loadWorldPage } from "@/app/_loaders/world-page";
import type {
  InterviewDto,
  InterviewWorkspace,
  PickerAgentDto,
  SegmentInfoDto,
} from "@/features/interviews/page-data";
import { getInterviewView } from "@/features/interviews/queries";
import { InterviewQuery } from "@/features/interviews/schemas";
import { assignColorSlots } from "@/features/worlds/view-models";
import { getRepositories, type Repositories } from "@/lib/db/repositories";
import { isAppError } from "@/lib/utils/errors";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function workspaceOf(groupId: string, repos: Repositories): Promise<InterviewWorkspace | null> {
  if (!UUID_PATTERN.test(groupId)) return null;
  const group = await repos.runGroups.findById(groupId);
  if (!group) return null;
  const [scenario, runs, world] = await Promise.all([
    repos.scenarios.findById(group.scenarioId),
    repos.runs.listByGroup(groupId),
    loadWorldPage(group.worldId),
  ]);
  const slots = assignColorSlots(
    (world?.segments ?? []).map((segment) => ({ id: segment.id, share: segment.share, colorSlot: segment.colorSlot })),
  );
  const segments: SegmentInfoDto[] = (world?.segments ?? []).map((segment) => ({
    id: segment.id,
    name: segment.name,
    slot: slots[segment.id] ?? 1,
    agents: segment.sampledCount,
  }));
  const agents: PickerAgentDto[] = (world?.agents ?? []).map((agent) => ({
    id: agent.id,
    index: agent.index,
    name: agent.name,
    handle: agent.handle.startsWith("@") ? agent.handle : `@${agent.handle}`,
    segmentId: agent.segmentId,
    influenceTier: agent.influenceTier,
    baseline: { sentiment: agent.baseline.sentiment, intent: agent.baseline.intent },
  }));
  return {
    groupId,
    label: group.label,
    scenarioId: group.scenarioId,
    scenarioTitle: scenario?.title ?? "Scenario",
    variables: group.variant.variables,
    replicas: runs.map((run) => ({ index: run.replicaIndex, currentRound: run.currentRound })),
    segments,
    agents,
  };
}

/** R28 for the page: the chat or panel named in the URL, or null when it does not exist or is not in this group. */
export async function loadInterview(id: string | null, groupId: string): Promise<InterviewDto | null> {
  if (id === null || !UUID_PATTERN.test(id)) return null;
  try {
    const { data } = await getInterviewView(id, InterviewQuery.parse({}));
    return data.interview.runGroupId === groupId ? data.interview : null;
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

/** Group, scenario, replicas, segments and agents for the page; a missing group is a 404 (PD-30). */
export async function loadWorkspace(groupId: string): Promise<InterviewWorkspace> {
  try {
    const workspace = await workspaceOf(groupId, await getRepositories());
    if (!workspace) notFound();
    return workspace;
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}
