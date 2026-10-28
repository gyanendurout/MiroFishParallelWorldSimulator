import "server-only";

import type { AgentSummaryDto, WorldPageData } from "@/features/worlds/page-data";
import { getWorldView, type WorldPageDto } from "@/features/worlds/queries";
import { WorldQuery } from "@/features/worlds/schemas";
import { isAppError } from "@/lib/utils/errors";
import { createLogger } from "@/lib/utils/logger";
import { PAGE_LIMIT_MAX } from "@/lib/utils/pagination";

const log = createLogger("world-page");
const MAX_PAGES = 4;

/** Every agent of the world, read page by page through R11 (a world holds at most 300). */
async function allAgents(worldId: string, first: WorldPageDto): Promise<AgentSummaryDto[]> {
  const agents = [...first.agents.items];
  let cursor = first.agents.nextCursor;
  for (let page = 1; cursor && page < MAX_PAGES; page += 1) {
    const next = (await getWorldView(worldId, WorldQuery.parse({ limit: PAGE_LIMIT_MAX, cursor }))).data;
    if (!("agents" in next)) break;
    agents.push(...next.agents.items);
    cursor = next.agents.nextCursor;
  }
  return agents;
}

/**
 * Segments, diversity stats and agents of a world (R11); null when the world has no spec or stats yet.
 * `agents: "none"` reads one agent only, for callers that need the segments (the Overview bar).
 */
export async function loadWorldPage(
  worldId: string,
  options: Readonly<{ agents?: "all" | "none" }> = {},
): Promise<WorldPageData | null> {
  const all = options.agents !== "none";
  try {
    const { data } = await getWorldView(worldId, WorldQuery.parse({ limit: all ? PAGE_LIMIT_MAX : 1 }));
    if (!("agents" in data) || !data.world.stats) return null;
    return {
      worldId,
      stats: data.world.stats,
      segments: data.segments,
      agents: all ? await allAgents(worldId, data) : [],
    };
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") return null;
    log.error("world page failed", { worldId, error });
    throw error;
  }
}
