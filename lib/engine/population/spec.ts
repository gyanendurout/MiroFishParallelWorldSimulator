// lib/engine/population/spec.ts
import { mockSeedKey } from "@/lib/ai/mock";
import {
  buildPopulationSpecPrompt,
  PROMPT_VERSION as SPEC_VERSION,
} from "@/lib/ai/prompts/population-spec";
import type { ScenarioRecord, WorldRecord } from "@/lib/db/repositories";
import {
  NormalizedPopulationSpecSchema,
  normalizePopulationSpec,
  PopulationSpecLLMSchema,
  PopulationSpecSchema,
  type FixedSegment,
  type NormalizedPopulationSpec,
  type SegmentSource,
} from "@/lib/engine/schemas";
import { exampleByKey } from "@/lib/templates";

import { callSettings, modelLabel, stepNames } from "../calls";
import { PERSONA } from "../constants";
import { domainEvent, stepResult, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import { librarySegments, overlayActors } from "./library";
import { defaultCommunities, templateGuidance } from "./templates";

/** Prompt inputs from the knowledge graph (ENGINE §3.2): the most salient entities and facts, facts within a character budget. */
const TOP_ENTITIES = 60;
const TOP_FACTS = 40;
const MAX_FACT_CHARS = 6000;
const PERCENT = 100;

/** Where the segments come from (scenario settings; an example adds its skeptic, plan decision D30). */
export function segmentSources(scenario: ScenarioRecord): {
  readonly source: SegmentSource;
  readonly fixedSegments: readonly FixedSegment[] | null;
} {
  const s = scenario.settings;
  if (s.segmentSource === "library")
    return {
      source: "library",
      fixedSegments: librarySegments(
        s.libraryShares ?? {},
        exampleByKey(scenario.exampleKey ?? "")?.skeptic,
      ),
    };
  if (s.segmentSource === "user")
    return {
      source: "user",
      fixedSegments: (s.userSegments ?? []).map((u) => ({
        name: u.name,
        share: u.share / PERCENT,
        description: u.description,
      })),
    };
  return { source: "seeds", fixedSegments: null };
}

/** The longest prefix of `texts` whose total length stays within `max` characters. */
function takeChars(texts: readonly string[], max: number): string[] {
  let used = 0;
  return texts.filter((t) => (used += t.length) <= max);
}

async function generateSpec(
  ctx: EngineContext,
  scenario: ScenarioRecord,
  world: WorldRecord,
): Promise<NormalizedPopulationSpec> {
  const [entities, facts] = await Promise.all([
    ctx.repos.knowledge.listEntities(scenario.id, { limit: TOP_ENTITIES }),
    ctx.repos.knowledge.listFacts(scenario.id, TOP_FACTS),
  ]);
  const topEntities = entities.map((e) => ({ name: e.name, type: e.type, salience: e.salience }));
  const sources = segmentSources(scenario);
  const subjectName =
    scenario.subjectHint ??
    topEntities.find((e) => e.type === "brand" || e.type === "product")?.name ??
    "the subject";
  const communities = defaultCommunities(scenario.template);
  const prompt = buildPopulationSpecPrompt({
    question: scenario.question,
    template: scenario.template,
    templateGuidance: templateGuidance(scenario.template),
    subjectHint: scenario.subjectHint,
    isPublic: exampleByKey(scenario.exampleKey ?? "")?.subject.isPublic ?? false,
    targetSize: world.targetSize,
    fixedSegments: sources.fixedSegments,
    topEntities,
    topFacts: takeChars(
      facts.map((f) => f.statement),
      MAX_FACT_CHARS,
    ),
    communities,
    actors: overlayActors(world.targetSize, subjectName),
  });
  const result = await ctx.ai.structured({
    ...callSettings(ctx.env, "population_spec"),
    signal: ctx.signal,
    purpose: "population_spec",
    promptVersion: SPEC_VERSION,
    llmSchema: PopulationSpecLLMSchema,
    schema: NormalizedPopulationSpecSchema,
    normalize: (raw) =>
      normalizePopulationSpec(raw, {
        source: sources.source,
        ...(sources.fixedSegments ? { fixedSegments: sources.fixedSegments } : {}),
        defaultCommunities: communities,
      }),
    instructions: prompt.instructions,
    prompt: prompt.prompt,
    ref: { scenarioId: scenario.id, refType: "world", refId: world.id, worldId: world.id },
    stepId: stepNames.populationSpec,
    mockContext: prompt.mock,
    mockSeedKey: mockSeedKey(world.seed, "population_spec", 0, 0),
  });
  return result.value;
}

/** Step population-spec (DM §8.2): queued → building, spec (generated or reused), a rebuild clears the old population. */
export const populationSpecStep: EngineStep<
  { worldId: string; reuseSpec: boolean },
  { segments: number; communities: number; actors: number; agentBatches: number }
> = async (ctx, input) => {
  const world = must(await ctx.repos.worlds.findById(input.worldId), "World");
  const scenario = must(await ctx.repos.scenarios.findById(world.scenarioId), "Scenario");
  await ctx.repos.worlds.transition(world.id, "building", { error: null });
  const { spec, repairs } =
    input.reuseSpec && world.spec
      ? { spec: PopulationSpecSchema.parse(world.spec), repairs: [] }
      : await generateSpec(ctx, scenario, world);
  const updatedAt = ctx.clock.now().toISOString();
  await ctx.repos.transaction(async (tx) => {
    await tx.worlds.clearPopulation(world.id);
    await tx.communities.upsertMany(
      spec.communities.map((c) => ({
        worldId: world.id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        topicTags: [...c.topicTags],
        segmentAffinity: { ...c.segmentAffinity },
        memberCount: 0,
      })),
    );
    await tx.worlds.update(world.id, {
      spec,
      modelIds: { ...world.modelIds, analyst: modelLabel(ctx, "analyst") },
      promptVersions: { ...world.promptVersions, populationSpec: SPEC_VERSION },
      progress: { phase: "population-spec", done: 1, total: 1, updatedAt },
    });
  });
  const events =
    repairs.length > 0
      ? [
          domainEvent("warn", "spec.repaired", `${repairs.length} spec repairs`, {
            repairs: [...repairs],
          }),
        ]
      : [];
  const total = world.targetSize + spec.namedActors.length;
  return stepResult(
    {
      segments: spec.segments.length,
      communities: spec.communities.length,
      actors: spec.namedActors.length,
      agentBatches: Math.ceil(total / PERSONA.agentsPerStep),
    },
    events,
    { phase: "population-spec", done: 1, total: 1 },
  );
};
