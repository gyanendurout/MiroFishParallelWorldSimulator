// tests/integration/worlds/agents.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AiClient, StructuredCallArgs } from "@/lib/ai/types";
import { agentsBatchStep } from "@/lib/engine/agents/build";
import { sampleWorldAgents } from "@/lib/engine/agents/sample";
import type { EngineContext } from "@/lib/engine/context";
import { populationSpecStep } from "@/lib/engine/population/spec";

import { createTestEngine, type TestEngine } from "../helpers/test-context";
import { createWorldRow, scenarioWithKnowledge } from "../helpers/engine-factories";

type RawPersonas = { personas: Record<string, unknown>[] };

/** A hostile writer: wrong echoes on every persona plus numbers it has no right to set. */
function tamperingClient(ctx: EngineContext): AiClient {
  return {
    provider: ctx.ai.provider,
    structured: <W, T>(args: StructuredCallArgs<W, T>) => {
      if (args.purpose !== "persona_batch") return ctx.ai.structured(args);
      const tamper = (raw: W): W => {
        const r = raw as unknown as RawPersonas;
        const personas = r.personas.map((p) => ({
          ...p,
          echo: { age: 99, segmentId: "WRONG" },
          stubbornness: 0.99,
          ocean: { o: 1, c: 1, e: 1, a: 1, n: 1 },
          sentiment: 1,
          baseline: { awareness: 1, sentiment: 1, intent: 1 },
        }));
        return { ...r, personas } as unknown as W;
      };
      return ctx.ai.structured({ ...args, normalize: (raw: W) => args.normalize(tamper(raw)) });
    },
  };
}

describe("agents-batch step (mock)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("writes N population agents and the named actors with fixed attributes and cached prefixes", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await createWorldRow(t.ctx, scenario.id, { size: 60, seed: 7 });
    const spec = await populationSpecStep(t.ctx, { worldId: world.id, reuseSpec: false });
    let personaCalls = 0;
    for (let batch = 1; batch <= spec.summary.agentBatches; batch++)
      personaCalls += (await agentsBatchStep(t.ctx, { worldId: world.id, batch })).summary
        .personaCalls;
    const agents = await t.ctx.repos.agents.listByWorld(world.id);
    expect([agents.length, personaCalls]).toEqual([60 + spec.summary.actors, 6]);
    const stored = (await t.ctx.repos.worlds.findById(world.id))?.spec;
    if (!stored) throw new Error("no spec");
    const sampled = sampleWorldAgents({
      spec: stored,
      n: 60,
      worldSeed: 7,
      indices: agents.map((a) => a.index),
    });
    agents.forEach((a, i) => {
      expect([a.attributes.stubbornness, a.attributes.ocean, a.baseline.sentiment]).toEqual([
        sampled[i]?.attributes.stubbornness,
        sampled[i]?.attributes.ocean,
        sampled[i]?.baseline.sentiment,
      ]);
      expect(a.promptTokens).toBeGreaterThanOrEqual(512);
      expect(a.handle).toMatch(/^@[a-z0-9_]{3,20}~\d+$/);
    });
    expect([
      agents.filter((a) => a.actorRole !== null).every((a) => a.model === "spec"),
      agents.filter((a) => a.actorRole === null).every((a) => a.model === "mock"),
    ]).toEqual([true, true]);
  });

  it("re-requests missing personas once, then falls back deterministically", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await createWorldRow(t.ctx, scenario.id, { size: 12, seed: 5 });
    await populationSpecStep(t.ctx, { worldId: world.id, reuseSpec: false });
    let personaCalls = 0;
    const silent: AiClient = {
      provider: t.ctx.ai.provider,
      structured: <W, T>(args: StructuredCallArgs<W, T>) => {
        if (args.purpose === "persona_batch") personaCalls += 1;
        return args.purpose !== "persona_batch"
          ? t.ctx.ai.structured(args)
          : t.ctx.ai.structured({
              ...args,
              normalize: (raw: W) =>
                args.normalize({ ...(raw as object), personas: [] } as unknown as W),
            });
      },
    };
    const result = await agentsBatchStep({ ...t.ctx, ai: silent }, { worldId: world.id, batch: 1 });
    expect([result.summary, personaCalls]).toEqual([
      { agents: 16, personaCalls: 4, fallbacks: 12 },
      4,
    ]);
    const agents = await t.ctx.repos.agents.listByWorld(world.id);
    const population = agents.filter((a) => a.actorRole === null);
    expect(population.every((a) => a.model === "fallback" && a.promptTokens >= 512)).toBe(true);
    expect(new Set(agents.map((a) => a.handle)).size).toBe(agents.length);
  });

  it("keeps exactly the sampled numbers against a tampering writer and reports one mismatch event", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await createWorldRow(t.ctx, scenario.id, { size: 12, seed: 11 });
    await populationSpecStep(t.ctx, { worldId: world.id, reuseSpec: false });
    const result = await agentsBatchStep(
      { ...t.ctx, ai: tamperingClient(t.ctx) },
      { worldId: world.id, batch: 1 },
    );
    const agents = await t.ctx.repos.agents.listByWorld(world.id);
    const spec = (await t.ctx.repos.worlds.findById(world.id))?.spec;
    if (!spec) throw new Error("no spec");
    const sampled = sampleWorldAgents({
      spec,
      n: 12,
      worldSeed: 11,
      indices: agents.map((a) => a.index),
    });
    agents.forEach((a, i) => {
      const s = sampled[i];
      if (!s) throw new Error(`no sample for ${a.index}`);
      const { interestTags, ...numbers } = a.attributes;
      const { interestTags: sampledTags, ...sampledNumbers } = s.attributes;
      expect(numbers).toEqual(sampledNumbers);
      expect(interestTags.slice(0, sampledTags.length)).toEqual(sampledTags.slice(0, 8));
      const { stanceText, ...baseline } = a.baseline;
      expect([baseline, stanceText.length > 0]).toEqual([s.baseline, true]);
      expect([a.segmentId, a.activityTier, a.influenceTier]).toEqual([
        s.segmentId,
        s.activityTier,
        s.influenceTier,
      ]);
    });
    const mismatches = result.events.filter((e) => e.code === "persona.attribute_mismatch");
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]?.data).toEqual({
      agentIndexes: Array.from({ length: 12 }, (_, i) => i),
    });
  });
});
