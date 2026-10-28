import "server-only";

import { notFound } from "next/navigation";

import type { KnowledgeTabState } from "@/features/knowledge/components/knowledge-tab";
import { getKnowledgeGraph } from "@/features/knowledge/queries";
import { GraphQuery } from "@/features/knowledge/schemas";
import { getScenarioHub, type ScenarioHubDto } from "@/features/scenarios/queries";
import type { WorldVersion } from "@/features/worlds/components/world-version-menu";
import { runLetters } from "@/lib/utils/run-letters";
import { IdParams } from "@/lib/utils/api";
import { isAppError } from "@/lib/utils/errors";
import { createLogger } from "@/lib/utils/logger";

const log = createLogger("hub-page");

/** Worlds with the run letters that used them (PD-35: composed in app/, features never import each other). */
export function worldVersionsOf(hub: ScenarioHubDto): WorldVersion[] {
  const letters = runLetters(hub.runGroups);
  return hub.worlds.map((world) => ({
    id: world.id,
    version: world.version,
    builtAt: world.builtAt,
    createdAt: world.createdAt,
    usedBy: hub.runGroups
      .filter((group) => group.worldId === world.id)
      .map((group) => letters.get(group.id) ?? "?")
      .toSorted(),
  }));
}

/** R3 for the page: a missing scenario is a 404 page. */
export async function loadHub(id: string): Promise<ScenarioHubDto> {
  if (!IdParams.safeParse({ id }).success) notFound();
  try {
    return await getScenarioHub(id);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}

/** Knowledge tab state from the hub and R9. */
export async function loadKnowledgeState(hub: ScenarioHubDto): Promise<KnowledgeTabState> {
  const { scenario } = hub;
  if (scenario.status === "ingesting") {
    return { kind: "ingesting", done: scenario.progress?.done ?? 0, total: scenario.progress?.total ?? 0 };
  }
  if (scenario.status === "failed") {
    return { kind: "error", message: scenario.error?.message ?? "Reading the seeds failed." };
  }
  if (!scenario.knowledgeStats) return { kind: "empty" };
  try {
    return { kind: "ready", graph: await getKnowledgeGraph(scenario.id, GraphQuery.parse({})) };
  } catch (error) {
    log.error("knowledge graph failed", { scenarioId: scenario.id, error });
    return { kind: "error", message: "The graph couldn’t be drawn. Try again in a moment." };
  }
}
