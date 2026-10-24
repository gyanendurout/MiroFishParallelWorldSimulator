import "server-only";

import { getEnv } from "@/lib/config/env";
import {
  getRepositories,
  requireRow,
  type Repositories,
  type ScenarioRecord,
  type SeedRecord,
} from "@/lib/db/repositories";
import { prepareSeed, type PreparedSeed, type SeedSource } from "@/lib/engine";
import { toSeedDto, type SeedDto } from "@/lib/engine/schemas/dto";
import { AppError, InvalidStateError, LimitExceededError } from "@/lib/utils/errors";

export type SeedRejection = {
  readonly filename: string;
  readonly error: { readonly code: string; readonly message: string };
};
export type AddSeedsResult = {
  readonly seeds: readonly SeedDto[];
  readonly rejected: readonly SeedRejection[];
};
export type DeleteSeedResult = {
  readonly deleted: string;
  readonly knowledgeStale: boolean;
  readonly scenarioId: string;
};
type Outcome =
  { readonly seed: SeedRecord } | { readonly source: SeedSource; readonly error: AppError };

function assertNotIngesting(scenario: ScenarioRecord): void {
  if (scenario.status !== "ingesting") return;
  throw new InvalidStateError(
    "Seeds can't change while the knowledge graph is being built.",
    "ingesting",
    scenario.status,
  );
}

/**
 * One short transaction per seed under the scenario row lock: the status check, the duplicate and
 * cap checks of `seeds.insertChecked` (MAX_SEEDS, MAX_SEED_CHARS from getEnv) and the stale flag.
 */
async function insertSeed(
  repos: Repositories,
  scenarioId: string,
  seed: PreparedSeed,
): Promise<SeedRecord> {
  const env = getEnv();
  return repos.transaction(async (tx) => {
    const scenario = await requireRow(tx.scenarios.lockForUpdate(scenarioId), "Scenario");
    assertNotIngesting(scenario);
    const row = await tx.seeds.insertChecked(
      { scenarioId, ...seed },
      { maxSeeds: env.MAX_SEEDS, maxSeedChars: env.MAX_SEED_CHARS },
    );
    if (scenario.status === "ready")
      await tx.scenarios.update(scenarioId, { knowledgeStale: true });
    return row;
  });
}

async function addOne(
  repos: Repositories,
  scenarioId: string,
  source: SeedSource,
): Promise<Outcome> {
  try {
    return { seed: await insertSeed(repos, scenarioId, await prepareSeed(source)) };
  } catch (error) {
    if (error instanceof AppError && error.status < 500) return { source, error };
    throw error;
  }
}

const rejection = (outcome: {
  readonly source: SeedSource;
  readonly error: AppError;
}): SeedRejection => ({
  filename: outcome.source.kind === "file" ? outcome.source.filename : outcome.source.kind,
  error: { code: outcome.error.code, message: outcome.error.message },
});

/** R6 pre-check, run before the route reads the body: the scenario exists and is not extracting. */
export async function assertCanAddSeeds(scenarioId: string): Promise<void> {
  const repos = await getRepositories();
  assertNotIngesting(await requireRow(repos.scenarios.findById(scenarioId), "Scenario"));
}

/** R6 — sequential so caps stay exact; when every source is rejected the request fails with the first error. */
export async function addSeeds(
  scenarioId: string,
  sources: readonly SeedSource[],
): Promise<AddSeedsResult> {
  const repos = await getRepositories();
  await assertCanAddSeeds(scenarioId);
  const maxSeeds = getEnv().MAX_SEEDS;
  if (sources.length > maxSeeds) {
    throw new LimitExceededError(`A scenario can have at most ${maxSeeds} seeds.`, {
      limit: "MAX_SEEDS",
      max: maxSeeds,
      actual: sources.length,
    });
  }
  const outcomes: Outcome[] = [];
  for (const source of sources) outcomes.push(await addOne(repos, scenarioId, source));
  const failures = outcomes.flatMap((outcome) => ("error" in outcome ? [outcome] : []));
  if (failures[0] && failures.length === outcomes.length) throw failures[0].error;
  return {
    seeds: outcomes.flatMap((outcome) => ("seed" in outcome ? [toSeedDto(outcome.seed)] : [])),
    rejected: failures.map(rejection),
  };
}

/** R7 */
export async function deleteSeed(seedId: string): Promise<DeleteSeedResult> {
  return (await getRepositories()).transaction(async (tx) => {
    const seed = await requireRow(tx.seeds.findById(seedId), "Seed");
    const scenario = await requireRow(tx.scenarios.lockForUpdate(seed.scenarioId), "Scenario");
    assertNotIngesting(scenario);
    await tx.seeds.remove(seedId);
    const knowledgeStale = scenario.knowledgeStale || scenario.status === "ready";
    if (knowledgeStale !== scenario.knowledgeStale) {
      await tx.scenarios.update(scenario.id, { knowledgeStale });
    }
    return { deleted: seedId, knowledgeStale, scenarioId: scenario.id };
  });
}
