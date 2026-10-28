import "server-only";

import { getEnv } from "@/lib/config/env";
import {
  getRepositories,
  requireRow,
  type Repositories,
  type ScenarioRecord,
} from "@/lib/db/repositories";
import { prepareSeed, type PreparedSeed } from "@/lib/engine";
import type { ExampleScenario, ScenarioSettings } from "@/lib/engine/schemas";
import { EXAMPLES, exampleByKey, RUN_PRESETS } from "@/lib/templates";
import { InvalidStateError, ValidationError } from "@/lib/utils/errors";
import { cyrb128 } from "@/lib/utils/rng";

import { SCENARIO_SEED_LIMIT } from "./schemas";

/**
 * Built-in examples (FR-EX-01…05, addendum G13), on top of lib/templates/examples and the facade's
 * prepareSeed: the engine's own example helpers (T2.11a `loadExample`/`exampleRunGroups`) have not
 * landed in the facade yet. The seed formula is the one T2.11a specifies, so rows stay identical.
 */

export type LoadedExample = { readonly scenario: ScenarioRecord; readonly created: boolean };
export type TryExampleResult = {
  readonly scenarioId: string;
  /** How far the example got: tryExample stops at extracting/ready; the composed action continues to the world and the run groups. */
  readonly stage: "extracting" | "ready" | "building_world" | "running";
};

/** A fixed scenario seed per example, so every installation simulates the same example worlds (FR-EX-04). */
export function exampleSeed(key: string): number {
  return (cyrb128(`pws:example:${key}`)[0] ?? 0) % SCENARIO_SEED_LIMIT;
}

function exampleDef(key: string): ExampleScenario {
  const def = exampleByKey(key);
  if (!def) throw new ValidationError(`Unknown example "${key}".`, { reason: "unknown_example" });
  return def;
}

/** ENGINE §3.5: library segments with the example's mix, its preset's size, report template and preset. */
function exampleSettings(def: ExampleScenario): ScenarioSettings {
  return {
    populationSize: RUN_PRESETS[def.preset].size,
    segmentSource: "library",
    libraryShares: { ...def.segmentMix },
    defaultReportTemplate: def.reportTemplate,
    defaultPreset: def.preset,
  };
}

/** Inside the caller's transaction, so a reset can delete and insert as one unit. */
async function insertExample(
  tx: Repositories,
  def: ExampleScenario,
  seeds: readonly PreparedSeed[],
): Promise<ScenarioRecord> {
  const scenario = await tx.scenarios.insert({
    title: def.title,
    question: def.question,
    template: def.template,
    subjectHint: def.subject.name,
    seed: exampleSeed(def.key),
    exampleKey: def.key,
    settings: exampleSettings(def),
  });
  for (const seed of seeds) await tx.seeds.insert({ scenarioId: scenario.id, ...seed });
  return scenario;
}

const prepareExampleSeeds = (def: ExampleScenario): Promise<PreparedSeed[]> =>
  Promise.all(
    def.seeds.map((seed) => prepareSeed({ kind: "text", text: seed.text, title: seed.title })),
  );

/** FR-EX-05: idempotent by example key; a load that loses the unique-key race returns the winner. */
export async function loadExample(key: string): Promise<LoadedExample> {
  const def = exampleDef(key);
  const repos = await getRepositories();
  const existing = await repos.scenarios.findByExampleKey(def.key);
  if (existing) return { scenario: existing, created: false };
  const seeds = await prepareExampleSeeds(def);
  try {
    return {
      scenario: await repos.transaction((tx) => insertExample(tx, def, seeds)),
      created: true,
    };
  } catch (error) {
    const winner = await repos.scenarios.findByExampleKey(def.key);
    if (winner) return { scenario: winner, created: false };
    throw error;
  }
}

/** API §7.2 `loadExamplesAction`: every example in display order. */
export async function loadExamples(): Promise<{
  readonly scenarioIds: string[];
  readonly created: number;
}> {
  const loaded: LoadedExample[] = [];
  for (const def of EXAMPLES) loaded.push(await loadExample(def.key));
  return {
    scenarioIds: loaded.map((entry) => entry.scenario.id),
    created: loaded.filter((entry) => entry.created).length,
  };
}

/**
 * FR-EX-03 "Try it": load the example and start its extraction. With a live provider the caller
 * must confirm the cost first. The world build and the `quick` run groups are added in T3.3.
 * `startExtraction` is injected (features never import each other; app/actions composes them).
 */
export async function tryExample(
  key: string,
  options: { readonly confirmLiveCost?: boolean },
  startExtraction: (scenarioId: string) => Promise<unknown>,
): Promise<TryExampleResult> {
  if (getEnv().AI_PROVIDER !== "mock" && options.confirmLiveCost !== true) {
    throw new ValidationError("Confirm the cost before running an example with a live model.", {
      reason: "live_cost_unconfirmed",
    });
  }
  const { scenario } = await loadExample(key);
  if (scenario.status === "ready") return { scenarioId: scenario.id, stage: "ready" };
  await startExtraction(scenario.id);
  return { scenarioId: scenario.id, stage: "extracting" };
}

/**
 * Reset = delete (with R5's jobs_active refusal) and a fresh load in ONE transaction: a failure leaves the existing
 * example untouched, and two resets cannot interleave. The seeds are prepared before the transaction opens.
 */
export async function resetExample(key: string): Promise<LoadedExample> {
  const def = exampleDef(key);
  const seeds = await prepareExampleSeeds(def);
  const repos = await getRepositories();
  return repos.transaction(async (tx) => {
    const existing = await tx.scenarios.findByExampleKey(def.key);
    if (existing) {
      const locked = await requireRow(tx.scenarios.lockForUpdate(existing.id), "Scenario");
      if (locked.status === "ingesting" || (await tx.scenarios.activeJobCount(locked.id)) > 0) {
        throw new InvalidStateError(
          "Stop the running jobs before deleting this scenario.",
          "jobs_active",
          locked.status,
        );
      }
      await tx.scenarios.remove(locked.id);
    }
    return { scenario: await insertExample(tx, def, seeds), created: true };
  });
}

export async function resetExamples(): Promise<{ readonly scenarioIds: string[] }> {
  const reset: LoadedExample[] = [];
  for (const def of EXAMPLES) reset.push(await resetExample(def.key));
  return { scenarioIds: reset.map((entry) => entry.scenario.id) };
}
