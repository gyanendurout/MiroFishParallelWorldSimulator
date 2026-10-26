// tests/integration/helpers/engine-factories.ts — grows task by task; helpers mirror Phase 3's commands and the jobs' step order (Phase 1's factories.ts stays for repository tests)
import type { GroupEventInput, InterviewRecord, RunGroupRecord, RunRecord, ScenarioRecord, SeedRecord, WorldRecord } from "@/lib/db/repositories";
import { agentsBatchStep } from "@/lib/engine/agents/build";
import type { EngineContext } from "@/lib/engine/context";
import {
  knowledgeChunkStep,
  knowledgeExtractBatchStep,
  knowledgeFinalizeStep,
  knowledgeMergeStep,
  type MergeSummary,
} from "@/lib/engine/knowledge/extract";
import { nextPanelOrdinal, resolvePanelAgents } from "@/lib/engine/interview/panel-steps";
import { populationSpecStep } from "@/lib/engine/population/spec";
import { finalizeWorldStep } from "@/lib/engine/population/world";
import { eventMinute, roundForMinute, roundWindows } from "@/lib/engine/rounds/schedule";
import { prepareSeed } from "@/lib/engine/scenarios/seeds";
import { seedPostsStep, socialGraphStep } from "@/lib/engine/social-graph/steps";
import type { ActorRole, EventAuthorKind, PanelQuestion, PanelSelection, Platform, RunConfig, ScenarioSettings, ScenarioTemplate, WorldVars } from "@/lib/engine/schemas";
import { scenarioTemplateDefaults } from "@/lib/templates";

import { ESTIMATE, RUN_CONFIG } from "./factories";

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
  const merge = await knowledgeMergeStep(ctx, { scenarioId, expectedChunks: chunk.summary.chunks });
  await knowledgeFinalizeStep(ctx, { scenarioId, merge: merge.summary });
  return merge.summary;
}

export async function scenarioWithKnowledge(
  ctx: EngineContext,
  overrides: ScenarioOverrides = {},
): Promise<ScenarioRecord> {
  const { scenario } = await seedScenario(ctx, overrides);
  await extractKnowledge(ctx, scenario.id);
  return (await ctx.repos.scenarios.findById(scenario.id)) ?? scenario;
}

/** Phase 3's createWorld command: a queued row (name "World A v1 · seed N"). */
export async function createWorldRow(
  ctx: EngineContext,
  scenarioId: string,
  input: { size: number; seed: number; specSource?: WorldRecord["specSource"] },
): Promise<WorldRecord> {
  return ctx.repos.worlds.insert({
    scenarioId,
    name: `World A v1 · seed ${input.seed}`,
    seed: input.seed,
    targetSize: input.size,
    specSource: input.specSource ?? "generated",
  });
}

/** population-spec → agents-batch-NN → social-graph → seed-posts → finalize, like the build-world job. */
export async function buildWorld(
  ctx: EngineContext,
  scenarioId: string,
  input: { size: number; seed: number },
): Promise<WorldRecord> {
  const world = await createWorldRow(ctx, scenarioId, input);
  const spec = await populationSpecStep(ctx, { worldId: world.id, reuseSpec: false });
  for (let batch = 1; batch <= spec.summary.agentBatches; batch++)
    await agentsBatchStep(ctx, { worldId: world.id, batch });
  const graph = await socialGraphStep(ctx, { worldId: world.id });
  await seedPostsStep(ctx, { worldId: world.id });
  await finalizeWorldStep(ctx, { worldId: world.id, graph: graph.summary.graph });
  return (await ctx.repos.worlds.findById(world.id)) ?? world;
}

const EVENT_SENTIMENT: Partial<Record<EventAuthorKind, number>> = { brand: 0.6, competitor: -0.2 }; // DM §4.12 defaults
export type FactoryEvent = { readonly day: number; readonly time: string; readonly authorKind: EventAuthorKind; readonly actorRole?: ActorRole; readonly authorLabel?: string; readonly platform: Platform; readonly communitySlug?: string; readonly title: string; readonly content: string; readonly variables?: WorldVars; readonly aboutSubject?: boolean };

async function eventRows(ctx: EngineContext, world: WorldRecord, config: RunConfig, events: readonly FactoryEvent[]): Promise<GroupEventInput[]> {
  const actors = (await ctx.repos.agents.listByWorld(world.id)).filter((a) => a.actorRole !== null);
  const windows = roundWindows(config.schedule);
  return events.flatMap((e, ordinal) => {
    const simMinute = eventMinute(e.day, e.time);
    const round = roundForMinute(windows, simMinute);
    const actor = e.actorRole ? actors.find((a) => a.actorRole === e.actorRole) : undefined;
    return round === null ? [] : [{
      ordinal, simMinute, round, authorKind: e.authorKind, authorAgentId: actor?.id ?? null, authorLabel: actor?.name ?? e.authorLabel ?? (e.authorKind === "narrator" ? "Narrator" : e.authorKind),
      platform: e.platform, communitySlug: e.platform === "forum" ? (e.communitySlug ?? null) : null, title: e.title, content: e.content, aboutSubject: e.aboutSubject ?? true,
      sentiment: EVENT_SENTIMENT[e.authorKind] ?? 0, variables: e.variables ?? {},
    }];
  });
}

/** Mirrors Phase 3's createRunGroup (D31): group + R queued runs (seed = base + i) + run events, in one transaction. */
export async function createRunGroup(ctx: EngineContext, input: { world: WorldRecord; label?: string; variables?: WorldVars; config?: Partial<RunConfig>; events?: readonly FactoryEvent[]; baseSeed?: number; autoReport?: boolean }): Promise<{ group: RunGroupRecord; runs: RunRecord[] }> {
  const config: RunConfig = { ...RUN_CONFIG, ...input.config };
  const scenario = await ctx.repos.scenarios.findById(input.world.scenarioId);
  const label = input.label ?? "$249";
  return ctx.repos.runGroups.createWithReplicas({
    group: {
      scenarioId: input.world.scenarioId, worldId: input.world.id, label, variant: { label, description: "", variables: input.variables ?? {} }, config,
      baseSeed: input.baseSeed ?? scenario?.seed ?? 1000, replicas: config.replicas, autoReport: input.autoReport ?? false, estimate: ESTIMATE,
    },
    events: await eventRows(ctx, input.world, config, input.events ?? []), totalRounds: roundWindows(config.schedule).length, now: ctx.clock.now(),
  });
}

/** Mirrors Phase 3's createPanel: resolve the agents, insert the queued panel interview and its status event. */
export async function createPanel(ctx: EngineContext, input: { runId: string; runGroupId: string; selection: PanelSelection; questions: PanelQuestion[]; title?: string }): Promise<InterviewRecord> {
  const run = await ctx.repos.runs.findById(input.runId);
  const ordinal = await nextPanelOrdinal(ctx, input.runId);
  const agentIds = await resolvePanelAgents(ctx, { runId: input.runId, selection: input.selection, ordinal });
  return ctx.repos.transaction(async (tx) => {
    const row = await tx.interviews.insert({
      scenarioId: run?.scenarioId ?? "", runGroupId: input.runGroupId, runId: input.runId, kind: "panel", status: "queued", agentId: null, title: input.title ?? "Price panel",
      panel: { selection: input.selection, questions: input.questions, runId: input.runId, replicaIndex: run?.replicaIndex ?? 0 }, agentIds, promptVersion: "panel-answer@1", seed: run?.seed ?? 0, seedOrdinal: ordinal,
    });
    await tx.jobEvents.appendStatus({ scenarioId: row.scenarioId, refType: "interview", refId: row.id, from: null, to: "queued" });
    return row;
  });
}
