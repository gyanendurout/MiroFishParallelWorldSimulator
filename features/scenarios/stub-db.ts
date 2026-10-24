import "server-only";

/**
 * TEMPORARY in-memory backend (phase 4 plan §0.3 gate; delete with stub-queries.ts and stub-actions.ts when Lane B
 * T3.2 lands, at the latest in T4.7.5). It lives on `globalThis` under a shared symbol so the scenarios, seeds and
 * knowledge stubs see one store without importing each other (features never import features). Process memory only:
 * nothing survives a server restart, which is acceptable for UI work before the API exists.
 */
import { getEnv } from "@/lib/config/env";

import type { ScenarioDto, ScenarioSummaryDto } from "./contract-stub";
import { dashboardFixture } from "./fixtures";

export type StubScenario = ScenarioDto & Pick<ScenarioSummaryDto, "lastRunGroup">;
/** Only the fields the scenario stub reads; features/seeds/stub-db.ts owns the full seed shape. */
type StubSeedRef = Readonly<{ scenarioId: string; dto: unknown }>;
type StubDb = {
  fixturesLoaded: boolean;
  scenarios: Map<string, StubScenario>;
  seeds: Map<string, StubSeedRef>;
  requests: Map<string, string>;
};

const KEY = Symbol.for("pws.ui-stub-db");
const DEFAULT_SEED = 1000;

function fromSummary(summary: ScenarioSummaryDto): StubScenario {
  return {
    ...summary,
    description: null,
    settings: { populationSize: 80, segmentSource: "seeds", defaultPreset: "standard" },
    seed: DEFAULT_SEED,
    knowledgeStale: false,
    progress: null,
    error: null,
    createdAt: summary.updatedAt,
  };
}

export function stubDb(): StubDb {
  const holder = globalThis as { [KEY]?: Partial<StubDb> };
  const db = (holder[KEY] ??= {});
  db.scenarios ??= new Map();
  db.seeds ??= new Map();
  db.requests ??= new Map();
  db.fixturesLoaded ??= false;
  const full = db as StubDb;
  if (!full.fixturesLoaded && getEnv().USE_FIXTURES) {
    full.fixturesLoaded = true;
    for (const summary of dashboardFixture) full.scenarios.set(summary.id, fromSummary(summary));
  }
  return full;
}

export function newStubScenario(
  fields: Pick<ScenarioDto, "id" | "question" | "template" | "title" | "settings"> &
    Partial<Pick<ScenarioDto, "description">>,
  now: string,
): StubScenario {
  return {
    description: null,
    ...fields,
    status: "draft",
    seed: DEFAULT_SEED,
    knowledgeStale: false,
    costUsd: 0,
    progress: null,
    error: null,
    exampleKey: null,
    createdAt: now,
    updatedAt: now,
    lastRunGroup: null,
  };
}

/** The R3 `ScenarioDto` (the stored row also carries the R2 `lastRunGroup`). */
export function toScenarioDto(stored: StubScenario): ScenarioDto {
  return Object.fromEntries(
    Object.entries(stored).filter(([key]) => key !== "lastRunGroup"),
  ) as ScenarioDto;
}
