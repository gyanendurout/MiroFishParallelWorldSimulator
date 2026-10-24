import "server-only";

import { notFound } from "next/navigation";

import type { KnowledgeTabState } from "@/features/knowledge/components/knowledge-tab";
import { knowledgeFixture } from "@/features/knowledge/fixtures";
import { getKnowledgeGraph } from "@/features/knowledge/queries";
import { GraphQuery } from "@/features/knowledge/schemas";
import { hubFixture } from "@/features/scenarios/hub-fixture";
import { getScenarioHub, type ScenarioHubDto } from "@/features/scenarios/queries";
import type { WorldPageDto } from "@/features/worlds/contract-stub";
import { worldPageFixture } from "@/features/worlds/fixtures";
import type { WorldVersion } from "@/features/worlds/components/world-version-menu";
import { getEnv } from "@/lib/config/env";
import { runLetters } from "@/lib/utils/run-letters";
import { isAppError } from "@/lib/utils/errors";
import { createLogger } from "@/lib/utils/logger";

const log = createLogger("hub-page");
const FIXTURE_PREFIX = "fx-";
const BIG_FIXTURE_WORLD = "fx-wld-300";
const BIG_FIXTURE_SIZE = 300;

const isFixtureScenario = (id: string): boolean => getEnv().USE_FIXTURES && id.startsWith(FIXTURE_PREFIX);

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

/** R3 for the page: a missing scenario is a 404 page; fixtures only for `fx-` ids with USE_FIXTURES (PD-16). */
export async function loadHub(id: string): Promise<ScenarioHubDto> {
  if (isFixtureScenario(id)) {
    const fixture = hubFixture(id);
    if (!fixture) notFound();
    return fixture;
  }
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
  if (isFixtureScenario(scenario.id)) return { kind: "ready", graph: knowledgeFixture() };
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

/**
 * Segments and agents of a world. Contract stub (plan §0.3): `getWorldView` (Lane B T3.3) does not exist, so only
 * fixture worlds have a page; real worlds show their summary until it lands (T4.7.5 at the latest).
 */
export async function loadWorldPage(worldId: string): Promise<WorldPageDto | null> {
  if (!getEnv().USE_FIXTURES || !worldId.startsWith(FIXTURE_PREFIX)) return null;
  return worldPageFixture(worldId, worldId === BIG_FIXTURE_WORLD ? BIG_FIXTURE_SIZE : undefined);
}
