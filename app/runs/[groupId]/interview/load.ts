import "server-only";

import { notFound } from "next/navigation";

import { interviewFixture } from "@/features/interviews/fixtures";
import { isFixtureId } from "@/features/interviews/contract-stub";
import type {
  InterviewDto,
  InterviewWorkspace,
  PickerAgentDto,
  SegmentInfoDto,
} from "@/features/interviews/contract-stub";
import { hubFixture, HUB_FIXTURE_ID } from "@/features/scenarios/hub-fixture";
import { worldPageFixture } from "@/features/worlds/fixtures";
import { getEnv } from "@/lib/config/env";
import { getRepositories, type Repositories } from "@/lib/db/repositories";
import { isAppError } from "@/lib/utils/errors";

const FIXTURE_AGENT_COUNT = 40;
const FIXTURE_STARTED_ROUND = 12;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNAVAILABLE =
  "Agents for this world can’t be listed yet: the world read is still being built, so interviews open on example runs only.";

export type LoadedInterviewPage = Readonly<{
  workspace: InterviewWorkspace;
  interview: InterviewDto | null;
}>;

const priceOf = (label: string): Record<string, unknown> => {
  const price = Number(label.replace(/[^0-9.]/g, ""));
  return Number.isFinite(price) && price > 0 ? { price } : {};
};

/** PD-35: the world fixture's segments and agents composed with the hub fixture's run group (app/ owns the join). */
function fixtureWorkspace(groupId: string): InterviewWorkspace | null {
  const hub = hubFixture(HUB_FIXTURE_ID);
  const group = hub?.runGroups.find((candidate) => candidate.id === groupId);
  if (!hub || !group) return null;
  const world = worldPageFixture(group.worldId, FIXTURE_AGENT_COUNT);
  const segments: SegmentInfoDto[] = world.segments.map((segment) => ({
    id: segment.id,
    name: segment.name,
    slot: segment.colorSlot ?? 1,
    agents: segment.sampledCount,
  }));
  const agents: PickerAgentDto[] = world.agents.map((agent) => ({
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
    scenarioId: hub.scenario.id,
    scenarioTitle: hub.scenario.title,
    variables: priceOf(group.label),
    replicas: Array.from({ length: group.replicas }, (_, index) => ({
      index,
      currentRound: index < group.replicas - 1 ? FIXTURE_STARTED_ROUND : 0,
    })),
    segments,
    agents,
    unavailable: null,
  };
}

async function realWorkspace(groupId: string, repos: Repositories): Promise<InterviewWorkspace | null> {
  if (!UUID_PATTERN.test(groupId)) return null;
  const group = await repos.runGroups.findById(groupId);
  if (!group) return null;
  const [scenario, runs] = await Promise.all([
    repos.scenarios.findById(group.scenarioId),
    repos.runs.listByGroup(groupId),
  ]);
  return {
    groupId,
    label: group.label,
    scenarioId: group.scenarioId,
    scenarioTitle: scenario?.title ?? "Scenario",
    variables: group.variant.variables,
    replicas: runs.map((run) => ({ index: run.replicaIndex, currentRound: run.currentRound })),
    segments: [],
    agents: [],
    unavailable: UNAVAILABLE,
  };
}

const isFixtureMode = (id: string): boolean => getEnv().USE_FIXTURES && isFixtureId(id);

/** Contract stub for R28: fixtures only until Lane B T3.3 serves `GET /api/interviews/:id`. */
export function loadInterview(id: string | null): InterviewDto | null {
  if (id === null || !isFixtureMode(id)) return null;
  return interviewFixture(id);
}

/** Group, scenario, replicas, segments and agents for the page; a missing group is a 404 (PD-30). */
export async function loadWorkspace(groupId: string): Promise<InterviewWorkspace> {
  if (isFixtureMode(groupId)) {
    const fixture = fixtureWorkspace(groupId);
    if (!fixture) notFound();
    return fixture;
  }
  try {
    const workspace = await realWorkspace(groupId, await getRepositories());
    if (!workspace) notFound();
    return workspace;
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}
