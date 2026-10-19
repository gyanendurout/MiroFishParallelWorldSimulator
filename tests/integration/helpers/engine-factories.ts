// tests/integration/helpers/engine-factories.ts — grows task by task; helpers mirror Phase 3's commands and the jobs' step order (Phase 1's factories.ts stays for repository tests)
import type { ScenarioRecord, SeedRecord } from "@/lib/db/repositories";
import type { EngineContext } from "@/lib/engine/context";
import {
  knowledgeChunkStep,
  knowledgeExtractBatchStep,
  knowledgeFinalizeStep,
  knowledgeMergeStep,
  type MergeSummary,
} from "@/lib/engine/knowledge/extract";
import { prepareSeed } from "@/lib/engine/scenarios/seeds";
import type { ScenarioSettings, ScenarioTemplate } from "@/lib/engine/schemas";
import { scenarioTemplateDefaults } from "@/lib/templates";

export const TEST_QUESTION = "Is a $249 price supportable for the Kestrel Apex Foam paddle?";
export const TEST_SEED_TEXT = [
  "As of 2026-10-18: Kestrel Apex Foam launches at $249 with a foam core.",
  "Reviewers compare Kestrel Apex Foam with the Leader Flagship, a market-leading $300 paddle.",
  "The Leader Flagship dominates tournament play.",
  "USA Pickleball sets a power limit of PBCoR 0.43 since 2025-11-01.",
  "USA Pickleball approval is required for sanctioned play.",
].join("\n\n");

export type ScenarioOverrides = {
  template?: ScenarioTemplate;
  seed?: number;
  subjectHint?: string;
  exampleKey?: string;
  settings?: Partial<ScenarioSettings>;
  seedText?: string;
};

/** Inserts a draft scenario and one pasted-text seed, like Phase 3's createScenario + addTextSeed commands. */
export async function seedScenario(
  ctx: EngineContext,
  overrides: ScenarioOverrides = {},
): Promise<{ scenario: ScenarioRecord; seed: SeedRecord }> {
  const template = overrides.template ?? "launch_pricing";
  const settings: ScenarioSettings = {
    ...scenarioTemplateDefaults(template),
    populationSize: 80,
    ...overrides.settings,
  };
  const scenario = await ctx.repos.scenarios.insert({
    title: TEST_QUESTION,
    question: TEST_QUESTION,
    template,
    subjectHint: overrides.subjectHint ?? "Kestrel Apex Foam",
    seed: overrides.seed ?? 1000,
    settings,
    exampleKey: overrides.exampleKey ?? null,
  });
  const prepared = await prepareSeed({
    kind: "text",
    text: overrides.seedText ?? TEST_SEED_TEXT,
    title: "Launch facts",
  });
  const seed = await ctx.repos.seeds.insert({ scenarioId: scenario.id, ...prepared });
  return { scenario, seed };
}

/** startExtraction (status ingesting) → chunk → extract-batch-NN → merge-entities → finalize, like the extract-knowledge job. */
export async function extractKnowledge(
  ctx: EngineContext,
  scenarioId: string,
): Promise<MergeSummary> {
  await ctx.repos.scenarios.transition(scenarioId, "ingesting", { error: null });
  const chunk = await knowledgeChunkStep(ctx, { scenarioId });
  for (let batch = 1; batch <= chunk.summary.batches; batch++)
    await knowledgeExtractBatchStep(ctx, { scenarioId, batch });
  const merge = await knowledgeMergeStep(ctx, { scenarioId });
  await knowledgeFinalizeStep(ctx, { scenarioId, merge: merge.summary });
  return merge.summary;
}
