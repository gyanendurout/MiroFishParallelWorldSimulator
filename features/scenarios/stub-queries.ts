import "server-only";

/**
 * TEMPORARY stand-ins for `features/scenarios/queries.ts` (Lane B T3.2): same names and API.md R2/R3 shapes, so
 * switching the page imports to `./queries` is the whole removal (T4.7.5 at the latest).
 */
import { NotFoundError } from "@/lib/utils/errors";

import type { ScenarioDto, ScenarioSummaryDto } from "./contract-stub";
import { stubDb, toScenarioDto, type StubScenario } from "./stub-db";

/** The R3 seed shape, read structurally from the shared store (the seeds stub writes it). */
export type HubSeedDto = Readonly<{
  id: string;
  kind: "file" | "url" | "text";
  title: string;
  wordCount: number;
  createdAt: string;
}>;
export type ScenarioHubStub = Readonly<{ scenario: ScenarioDto; seeds: readonly HubSeedDto[] }>;

const DEFAULT_LIMIT = 50;

function toSummary(scenario: StubScenario): ScenarioSummaryDto {
  const { id, title, question, template, status, costUsd, updatedAt, lastRunGroup, exampleKey } =
    scenario;
  return { id, title, question, template, status, costUsd, updatedAt, lastRunGroup, exampleKey };
}

/** R2: newest first; one page (the stub never has more than a handful of rows). */
export async function listScenarios(
  query: Readonly<{ limit?: number }> = {},
): Promise<{ items: ScenarioSummaryDto[]; nextCursor: string | null }> {
  const items = [...stubDb().scenarios.values()]
    .toSorted((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, query.limit ?? DEFAULT_LIMIT)
    .map(toSummary);
  return { items, nextCursor: null };
}

/** R3 (scenario and seeds only; worlds, runs, reports and interviews arrive with T4.3). */
export async function getScenarioHub(id: string): Promise<ScenarioHubStub> {
  const db = stubDb();
  const stored = db.scenarios.get(id);
  if (!stored) throw new NotFoundError("Scenario");
  const seeds = [...db.seeds.values()]
    .filter((seed) => seed.scenarioId === id)
    .map((seed) => seed.dto as HubSeedDto);
  return { scenario: toScenarioDto(stored), seeds };
}
