// lib/engine/social-graph/steps.ts
import { mockSeedKey } from "@/lib/ai/mock";
import {
  buildSeedPostsPrompt,
  PROMPT_VERSION as SEED_POSTS_VERSION,
  type SeedPostPromptSlot,
} from "@/lib/ai/prompts/seed-posts";
import type {
  AgentRecord,
  CommunityRecord,
  NewAgentRecord,
  NewCommunityRecord,
  NewPostRecord,
  WorldRecord,
} from "@/lib/db/repositories";
import {
  normalizeSeedPostBatch,
  SeedPostBatchLLMSchema,
  SeedPostBatchSchema,
  type PopulationSpec,
  type SeedPostBatch,
  type WorldStats,
} from "@/lib/engine/schemas";

import { renderAgentPrefix } from "../agents/prefix";
import type { SampledAgent } from "../agents/sample";
import { callSettings, stepNames } from "../calls";
import { SEED_POSTS } from "../constants";
import { domainEvent, stepResult, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import { brandMentionsOf } from "../rounds/brands";
import { mentionsAny } from "../text";
import { buildFollowGraph, toGraphAgent, type Edge } from "./build";
import {
  completeSeedPosts,
  planSeedPosts,
  resolveHandles,
  type SeedPostSlot,
  type SeedPostText,
} from "./seed-posts";
import { graphStats, repairCommunities, repairIsolates } from "./validate";

/** The fixed sampled view of a stored agent (awareness ≥ 0.5 ⇔ aware, ENGINE §4.2). */
const AWARE_THRESHOLD = 0.5;

export function sampledFromRow(row: AgentRecord): SampledAgent {
  const { awareness, sentiment, intent, confidence } = row.baseline;
  return {
    index: row.index,
    segmentId: row.segmentId,
    actorRole: row.actorRole,
    activityTier: row.activityTier,
    influenceTier: row.influenceTier,
    attributes: row.attributes,
    baseline: { awareness, sentiment, intent, confidence },
    aware: awareness >= AWARE_THRESHOLD,
  };
}

const actorOf = (world: WorldRecord, spec: PopulationSpec, a: AgentRecord) =>
  a.actorRole ? spec.namedActors[a.index - world.targetSize] : undefined;

/** The full insert row of a stored agent (agents.upsertMany rewrites the row on (world_id, index)). */
function asRow(agent: AgentRecord): NewAgentRecord {
  const { createdAt, ...row } = agent;
  void createdAt; // set by the database
  return row;
}

/** A stored community as its upsert row (on (world_id, slug)) with a new member count. */
function communityRow(stored: CommunityRecord, memberCount: number): NewCommunityRecord {
  const { id, createdAt, ...row } = stored;
  void id;
  void createdAt;
  return { ...row, memberCount };
}

/** Final handles (D8) and repaired communities, then the prefix re-rendered from exactly what is stored. */
function finalRows(
  world: WorldRecord,
  spec: PopulationSpec,
  agents: readonly AgentRecord[],
  communityOf: ReadonlyMap<number, readonly string[]>,
): AgentRecord[] {
  const handles = resolveHandles(agents);
  return agents.map((a) => {
    const handle = handles.get(a.index) ?? a.handle;
    const communities = [...(communityOf.get(a.index) ?? a.attributes.communities)];
    const updated = { ...a, handle, attributes: { ...a.attributes, communities } };
    const actor = actorOf(world, spec, a);
    const prefix = renderAgentPrefix({
      spec,
      name: a.name,
      handle,
      sampled: sampledFromRow(updated),
      persona: a.persona,
      ...(actor ? { actor } : {}),
    });
    return {
      ...updated,
      systemPrompt: prefix.systemPrompt,
      systemPromptHash: prefix.systemPromptHash,
      promptTokens: prefix.promptTokens,
    };
  });
}

export type GraphSummary = {
  edges: number;
  repairedIsolates: number;
  graph: WorldStats["graph"];
};

async function writeGraph(
  ctx: EngineContext,
  worldId: string,
  rows: readonly AgentRecord[],
  edges: readonly Edge[],
  members: Readonly<Record<string, number>>,
): Promise<void> {
  const idOf = new Map(rows.map((a) => [a.index, a.id]));
  const stored = await ctx.repos.communities.listByWorld(worldId);
  await ctx.repos.transaction(async (tx) => {
    await tx.agents.upsertMany(rows.map(asRow));
    await tx.agents.insertFollows(
      edges.map((e) => ({
        worldId,
        runId: null,
        followerId: must(idOf.get(e.follower), "follower"),
        followeeId: must(idOf.get(e.followee), "followee"),
        origin: "initial",
        round: 0,
      })),
    );
    await tx.communities.upsertMany(stored.map((c) => communityRow(c, members[c.slug] ?? 0)));
  });
}

/** Step social-graph: final handles (D8), follow graph, isolate and community repairs, member counts — one transaction. */
export const socialGraphStep: EngineStep<{ worldId: string }, GraphSummary> = async (
  ctx,
  { worldId },
) => {
  const world = must(await ctx.repos.worlds.findById(worldId), "World");
  const spec = must(world.spec, "World spec");
  const stored = await ctx.repos.agents.listByWorld(worldId);
  const graphAgents = stored.map((a) => toGraphAgent(sampledFromRow(a), actorOf(world, spec, a)));
  const communities = repairCommunities({ agents: graphAgents, communities: spec.communities });
  const built = buildFollowGraph({
    agents: communities.agents,
    worldSeed: world.seed,
    segments: spec.segments,
  });
  const repaired = repairIsolates({
    edges: built.edges,
    agents: communities.agents,
    worldSeed: world.seed,
  });
  const rows = finalRows(
    world,
    spec,
    stored,
    new Map(communities.agents.map((g) => [g.index, g.communities])),
  );
  const members = Object.fromEntries(
    spec.communities.map((c) => [
      c.slug,
      communities.agents.filter((a) => a.communities.includes(c.slug)).length,
    ]),
  );
  await writeGraph(ctx, worldId, rows, repaired.edges, members);
  const stats = graphStats({
    edges: repaired.edges,
    agents: communities.agents,
    repairedIsolates: repaired.repairedIsolates,
    n: world.targetSize,
  });
  return stepResult(
    {
      edges: repaired.edges.length,
      repairedIsolates: repaired.repairedIsolates,
      graph: stats.graph,
    },
    graphEvents(repaired.repairedIsolates, stats.warnings),
    { phase: "social-graph", done: 1, total: 1 },
  );
};

function graphEvents(repairedIsolates: number, warnings: readonly string[]) {
  return [
    ...(repairedIsolates > 0
      ? [
          domainEvent(
            "info",
            "graph.isolates_repaired",
            `${repairedIsolates} agents got extra follows`,
            { agents: repairedIsolates },
          ),
        ]
      : []),
    ...warnings.map((w) => domainEvent("warn", `graph.${w}`, w.replace(/_/g, " "), {})),
  ];
}

/** Template rows (run_id null): `like_count`, `base_like_count` and `engagement` all start at the synthetic likes. */
function seedRows(
  world: WorldRecord,
  spec: PopulationSpec,
  agents: readonly AgentRecord[],
  slots: readonly SeedPostSlot[],
  texts: readonly SeedPostText[],
): NewPostRecord[] {
  const byIndex = new Map(agents.map((a) => [a.index, a]));
  const names = [spec.subject.name, ...spec.subject.aliases];
  return slots.map((s, i) => {
    const author = must(byIndex.get(s.authorIndex), `Author ${s.authorIndex}`);
    const text = must(texts[i], `Seed post ${s.seq}`);
    const mentionsSubject = spec.subject.isPublic && mentionsAny(text.content, names);
    const brandMentions = brandMentionsOf({
      content: text.content,
      topics: text.topics,
      mentionsSubject,
      competitors: spec.competitors,
    });
    return {
      worldId: world.id,
      runId: null,
      round: 0,
      seq: s.seq,
      simMinute: s.simMinute,
      platform: s.platform,
      kind: "seed",
      communitySlug: s.communitySlug,
      authorAgentId: author.id,
      authorSegmentId: author.segmentId,
      content: text.content,
      sentiment: text.sentiment,
      topics: [...text.topics],
      mentionsSubject,
      brandMentions,
      authorIntent: author.baseline.intent,
      likeCount: s.likes,
      baseLikeCount: s.likes,
      engagement: s.likes,
    };
  });
}

function promptSlots(
  agents: ReadonlyMap<number, AgentRecord>,
  group: readonly SeedPostSlot[],
): SeedPostPromptSlot[] {
  return group.map((s, i) => {
    const a = must(agents.get(s.authorIndex), "author");
    return {
      ref: i + 1,
      author: `${a.name} (${a.handle})`,
      segment: a.segmentId ?? a.actorRole ?? "",
      tone: a.persona.voice.tone,
      platform: s.platform,
      community: s.communitySlug,
      topic: s.topic,
    };
  });
}

async function seedTextGroup(
  ctx: EngineContext,
  world: WorldRecord,
  spec: PopulationSpec,
  slots: readonly SeedPostPromptSlot[],
  group: number,
): Promise<SeedPostBatch> {
  const prompt = buildSeedPostsPrompt({
    worldBrief: spec.worldBrief,
    subject: spec.subject.name,
    subjectIsPublic: spec.subject.isPublic,
    slots,
  });
  const result = await ctx.ai.structured({
    ...callSettings(ctx.env, "seed_posts"),
    signal: ctx.signal,
    purpose: "seed_posts",
    promptVersion: SEED_POSTS_VERSION,
    llmSchema: SeedPostBatchLLMSchema,
    schema: SeedPostBatchSchema,
    normalize: (raw) =>
      normalizeSeedPostBatch(raw, {
        posts: slots.map((s) => ({ ref: s.ref, platform: s.platform })),
      }),
    fallback: () => ({ posts: [] }),
    instructions: prompt.instructions,
    prompt: prompt.prompt,
    ref: { scenarioId: world.scenarioId, refType: "world", refId: world.id, worldId: world.id },
    stepId: stepNames.seedPosts,
    mockContext: prompt.mock,
    mockSeedKey: mockSeedKey(world.seed, "seed_posts", 0, group),
  });
  return result.value;
}

async function seedTexts(
  ctx: EngineContext,
  world: WorldRecord,
  spec: PopulationSpec,
  agents: readonly AgentRecord[],
  slots: readonly SeedPostSlot[],
): Promise<SeedPostText[]> {
  const byIndex = new Map(agents.map((a) => [a.index, a]));
  const size = SEED_POSTS.batchSize;
  const groups = Array.from({ length: Math.ceil(slots.length / size) }, (_, g) =>
    slots.slice(g * size, (g + 1) * size),
  );
  const results = await Promise.all(
    groups.map(async (group, g) =>
      completeSeedPosts(
        await seedTextGroup(ctx, world, spec, promptSlots(byIndex, group), g),
        group,
      ),
    ),
  );
  return results.flat();
}

/** Step seed-posts (ENGINE §5.4): K warm-up posts on Day 0, texts in batches of 10, initial likes on the row. */
export const seedPostsStep: EngineStep<{ worldId: string }, { posts: number }> = async (
  ctx,
  { worldId },
) => {
  const world = must(await ctx.repos.worlds.findById(worldId), "World");
  const spec = must(world.spec, "World spec");
  const agents = await ctx.repos.agents.listByWorld(worldId);
  const slots = planSeedPosts({
    worldSeed: world.seed,
    population: agents.filter((a) => a.actorRole === null).map(sampledFromRow),
    communities: spec.communities,
  });
  const texts = await seedTexts(ctx, world, spec, agents, slots);
  await ctx.repos.posts.upsertMany(seedRows(world, spec, agents, slots, texts));
  return stepResult({ posts: slots.length }, [], { phase: "seed-posts", done: 1, total: 1 });
};
