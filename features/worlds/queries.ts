import "server-only";

import { z } from "zod";

import {
  getRepositories,
  requireRow,
  type Repositories,
  type WorldRecord,
} from "@/lib/db/repositories";
import type { PopulationSpec } from "@/lib/engine/schemas";
import {
  toAgentSummaryDto,
  toCommunityDto,
  toWorldDto,
  type AgentSummaryDto,
  type CommunityDto,
  type WorldDto,
} from "@/lib/engine/schemas/dto";
import { NotFoundError } from "@/lib/utils/errors";
import { payloadVersion, weakEtag } from "@/lib/utils/etag";
import { decodeCursor, toPage, type Page } from "@/lib/utils/pagination";

import type { WorldQuery } from "./schemas";

const AGENT_CURSOR = z.tuple([z.int().min(0), z.uuid()]);
export type WorldSegmentDto = PopulationSpec["segments"][number] & {
  readonly sampledCount: number;
};
export type WorldPageDto = {
  readonly world: WorldDto;
  readonly segments: readonly WorldSegmentDto[];
  readonly communities: readonly CommunityDto[];
  readonly agents: Page<AgentSummaryDto>;
};
export type AgentDetailDto = {
  readonly agent: AgentSummaryDto & { readonly systemPrompt?: string };
};

async function agentDetail(
  repos: Repositories,
  worldId: string,
  agentId: string,
  withPrompt: boolean,
): Promise<AgentDetailDto> {
  const agent = await repos.agents.findById(agentId);
  if (!agent || agent.worldId !== worldId) throw new NotFoundError("Agent");
  const summary = toAgentSummaryDto(agent);
  return { agent: withPrompt ? { ...summary, systemPrompt: agent.systemPrompt } : summary };
}

async function worldPage(
  repos: Repositories,
  world: WorldRecord,
  query: WorldQuery,
): Promise<WorldPageDto> {
  const after = query.cursor ? decodeCursor(query.cursor, AGENT_CURSOR) : undefined;
  const [rows, communities] = await Promise.all([
    repos.agents.page(world.id, {
      afterIndex: after?.[0],
      limit: query.limit,
      segment: query.segment,
      tier: query.tier,
      q: query.q,
    }),
    repos.communities.listByWorld(world.id),
  ]);
  return {
    world: toWorldDto(world),
    communities: communities.map(toCommunityDto),
    segments: (world.spec?.segments ?? []).map((segment) => ({
      ...segment,
      sampledCount: world.stats?.bySegment[segment.id] ?? 0,
    })),
    agents: toPage(rows, query.limit, (agent) => [agent.index, agent.id], toAgentSummaryDto),
  };
}

/** R11 - also the loader of the World tab (T4.3); `?agent=<id>&includePrompt=1` serves the persona drawer's "view prompt". */
export async function getWorldView(
  worldId: string,
  query: WorldQuery,
): Promise<{ readonly data: WorldPageDto | AgentDetailDto; readonly etag: string }> {
  const repos = await getRepositories();
  const world = await requireRow(repos.worlds.findById(worldId), "World");
  const data = query.agent
    ? await agentDetail(repos, worldId, query.agent, query.includePrompt === "1")
    : await worldPage(repos, world, query);
  return { data, etag: weakEtag({ updatedAt: world.updatedAt, version: payloadVersion(data) }) };
}
