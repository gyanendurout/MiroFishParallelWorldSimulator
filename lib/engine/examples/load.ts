// lib/engine/examples/load.ts
import type { ScenarioRecord } from "@/lib/db/repositories";
import type { ExampleScenario, PopulationSpec, RunPreset, ScenarioSettings, WorldVars } from "@/lib/engine/schemas";
import { EXAMPLES, exampleByKey, RUN_PRESETS } from "@/lib/templates";
import { ValidationError } from "@/lib/utils/errors";

import type { EngineContext } from "../context";
import { cyrb128 } from "../random";
import { toEventDraft, type RunEventDraft } from "../rounds/events";
import { prepareSeed, type PreparedSeed } from "../scenarios/seeds";

/** DATA_MODEL §4.1: 0 ≤ scenarios.seed < 2^31 − 8. */
const SEED_RANGE = 2 ** 31 - 8;

/** A fixed scenario seed per example, so every installation simulates the same example worlds (FR-EX-04). */
export const exampleSeed = (key: string): number => (cyrb128(`pws:example:${key}`)[0] ?? 0) % SEED_RANGE;

export function exampleDef(key: string): ExampleScenario {
  const def = exampleByKey(key);
  if (!def) throw new ValidationError(`Unknown example "${key}".`, { reason: "unknown_example" });
  return def;
}

/** ENGINE §3.5: library segments with the example's mix (its skeptic is read by population-spec, D30), its preset's size, report template and preset. */
function exampleSettings(def: ExampleScenario): ScenarioSettings {
  return { populationSize: RUN_PRESETS[def.preset].size, segmentSource: "library", libraryShares: { ...def.segmentMix }, defaultReportTemplate: def.reportTemplate, defaultPreset: def.preset };
}

async function insertExample(ctx: EngineContext, def: ExampleScenario, seeds: readonly PreparedSeed[]): Promise<ScenarioRecord> {
  return ctx.repos.transaction(async (tx) => {
    const scenario = await tx.scenarios.insert({
      title: def.title, question: def.question, template: def.template, subjectHint: def.subject.name, seed: exampleSeed(def.key), exampleKey: def.key, settings: exampleSettings(def),
    });
    for (const seed of seeds) await tx.seeds.insert({ scenarioId: scenario.id, ...seed });
    return scenario;
  });
}

/** FR-EX-05: idempotent by example key; a concurrent load that loses the unique-key race returns the winner's row. */
export async function loadExample(ctx: EngineContext, key: string): Promise<{ readonly scenario: ScenarioRecord; readonly created: boolean }> {
  const def = exampleDef(key);
  const existing = await ctx.repos.scenarios.findByExampleKey(def.key);
  if (existing) return { scenario: existing, created: false };
  const seeds = await Promise.all(def.seeds.map((s) => prepareSeed({ kind: "text", text: s.text, title: s.title })));
  try {
    return { scenario: await insertExample(ctx, def, seeds), created: true };
  } catch (error) {
    const winner = await ctx.repos.scenarios.findByExampleKey(def.key);
    if (winner) return { scenario: winner, created: false };
    throw error;
  }
}

/** API §7.2 `loadExamplesAction`: every example in display order. */
export async function loadExamples(ctx: EngineContext): Promise<{ readonly scenarioIds: string[]; readonly created: number }> {
  const loaded: { readonly scenario: ScenarioRecord; readonly created: boolean }[] = [];
  for (const def of EXAMPLES) loaded.push(await loadExample(ctx, def.key));
  return { scenarioIds: loaded.map((l) => l.scenario.id), created: loaded.filter((l) => l.created).length };
}

export type ExampleRunGroupDraft = { readonly label: string; readonly variables: WorldVars; readonly preset: RunPreset; readonly events: readonly RunEventDraft[] };

/** FR-EX-03 (`tryExample`, addendum G13): one run-group draft per variant on a built world's spec; each event carries the variant's values. */
export function exampleRunGroups(key: string, spec: PopulationSpec): ExampleRunGroupDraft[] {
  const def = exampleDef(key);
  return def.variants.map((v) => ({ label: v.label, variables: { ...v.variables }, preset: def.preset, events: def.events.map((e) => toEventDraft(e, spec, v.variables)) }));
}
