// lib/engine/population/world.ts
import { PROMPT_VERSION as PERSONA_VERSION } from "@/lib/ai/prompts/persona-batch";
import { PROMPT_VERSION as SEED_POSTS_VERSION } from "@/lib/ai/prompts/seed-posts";
import type { AgentRecord } from "@/lib/db/repositories";
import type { PopulationSpec, WorldStats } from "@/lib/engine/schemas";

import { modelLabel } from "../calls";
import { stepResult, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import { mean, populationSd } from "../math";
import type { GraphSummary } from "../social-graph/steps";

function tally(values: readonly string[]): Record<string, number> {
  return values.reduce<Record<string, number>>(
    (acc, v) => ({ ...acc, [v]: (acc[v] ?? 0) + 1 }),
    {},
  );
}

const meanSd = (xs: readonly number[]): { mean: number; sd: number } => ({
  mean: mean(xs) ?? 0,
  sd: populationSd(xs) ?? 0,
});

/** worlds.stats (DATA_MODEL §5): diversity audit of the population, the graph stats and prefix sizes. */
export function worldStats(
  agents: readonly AgentRecord[],
  spec: PopulationSpec,
  graph: WorldStats["graph"],
  seedPosts: number,
): WorldStats {
  const population = agents.filter((a) => a.actorRole === null);
  const ages = population.map((a) => a.attributes.age);
  const skeptic = new Set(spec.segments.filter((s) => s.isSkeptic).map((s) => s.id));
  const tokens = agents.map((a) => a.promptTokens).toSorted((a, b) => a - b);
  return {
    agents: population.length,
    actors: agents.length - population.length,
    bySegment: tally(population.map((a) => a.segmentId ?? "none")),
    activityTiers: {
      lurker: 0,
      occasional: 0,
      regular: 0,
      heavy: 0,
      ...tally(population.map((a) => a.activityTier)),
    },
    influenceTiers: {
      nano: 0,
      micro: 0,
      macro: 0,
      ...tally(population.map((a) => a.influenceTier)),
    },
    ageSpan: ages.length > 0 ? [Math.min(...ages), Math.max(...ages)] : [0, 0],
    regions: new Set(population.map((a) => a.attributes.region)).size,
    skepticShare:
      population.filter((a) => skeptic.has(a.segmentId ?? "")).length /
      Math.max(1, population.length),
    baselineSentiment: meanSd(population.map((a) => a.baseline.sentiment)),
    baselineIntent: meanSd(population.map((a) => a.baseline.intent)),
    graph,
    communityMembers: Object.fromEntries(
      spec.communities.map((c) => [
        c.slug,
        population.filter((a) => a.attributes.communities.includes(c.slug)).length,
      ]),
    ),
    seedPosts,
    promptTokens: {
      min: tokens[0] ?? 0,
      median: tokens[Math.floor(tokens.length / 2)] ?? 0,
      max: tokens.at(-1) ?? 0,
    },
  };
}

/** Step finalize of build-world: stats, then building → ready with worlds.transition (world.status event, built_at; DM §8.2). */
export const finalizeWorldStep: EngineStep<
  { worldId: string; graph: GraphSummary["graph"] },
  { agents: number; actors: number }
> = async (ctx, { worldId, graph }) => {
  const world = must(await ctx.repos.worlds.findById(worldId), "World");
  const spec = must(world.spec, "World spec");
  const [agents, seeds] = await Promise.all([
    ctx.repos.agents.listByWorld(worldId),
    ctx.repos.posts.listTemplates(worldId),
  ]);
  const stats = worldStats(agents, spec, graph, seeds.length);
  const updatedAt = ctx.clock.now().toISOString();
  await ctx.repos.transaction(async (tx) => {
    await tx.worlds.update(worldId, {
      stats,
      modelIds: { ...world.modelIds, agent: modelLabel(ctx, "agent") },
      promptVersions: {
        ...world.promptVersions,
        persona: PERSONA_VERSION,
        seedPosts: SEED_POSTS_VERSION,
      },
    });
    await tx.worlds.transition(worldId, "ready", {
      progress: { phase: "finalize", done: 1, total: 1, updatedAt },
    });
  });
  return stepResult({ agents: stats.agents, actors: stats.actors });
};

/** onFailure of build-world: failed with ErrorInfo (a world.status event); idempotent. */
export async function failWorld(
  ctx: EngineContext,
  input: { worldId: string; error: { code: string; message: string } },
): Promise<void> {
  const world = await ctx.repos.worlds.findById(input.worldId);
  if (!world || world.status === "failed" || world.status === "ready") return;
  await ctx.repos.worlds.transition(input.worldId, "failed", {
    error: {
      code: input.error.code,
      message: input.error.message,
      at: ctx.clock.now().toISOString(),
    },
  });
}
