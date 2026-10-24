// tests/integration/knowledge/extract-staging.test.ts — G2 review follow-ups: per-chunk staging, retries, fallbacks (ENGINE §2.2–2.3)
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AiClient, StructuredCallArgs, StructuredCallResult } from "@/lib/ai/types";
import type { EngineContext } from "@/lib/engine/context";
import {
  FALLBACK_MODEL,
  knowledgeChunkStep,
  knowledgeExtractBatchStep,
  knowledgeMergeStep,
} from "@/lib/engine/knowledge/extract";
import { prepareSeed } from "@/lib/engine/scenarios/seeds";
import { InternalError, UpstreamAiError } from "@/lib/utils/errors";

import { extractKnowledge, seedScenario, TEST_SEED_TEXT } from "../helpers/engine-factories";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

type Purpose = StructuredCallArgs<unknown, unknown>["purpose"];
type Behaviour = (
  args: StructuredCallArgs<unknown, unknown>,
  n: number,
) => "real" | "fallback" | "throw";

/** Wraps the mock client: counts calls per purpose and can force a fallback or a failure. */
function scriptedAi(ctx: EngineContext, behave: Behaviour = () => "real") {
  const counts = new Map<Purpose, number>();
  const ai: AiClient = {
    provider: ctx.ai.provider,
    structured: async <W, T>(args: StructuredCallArgs<W, T>): Promise<StructuredCallResult<T>> => {
      const n = (counts.get(args.purpose) ?? 0) + 1;
      counts.set(args.purpose, n);
      const mode = behave(args as StructuredCallArgs<unknown, unknown>, n);
      if (mode === "throw")
        throw new UpstreamAiError("down", { provider: "mock", reason: "provider_error" });
      if (mode === "fallback" && args.fallback)
        return { value: args.fallback(), status: "fallback", calls: [] };
      return ctx.ai.structured(args);
    },
  };
  return { ctx: { ...ctx, ai }, count: (p: Purpose) => counts.get(p) ?? 0 };
}

const PARAGRAPH_BREAK = "\n\n";
const paragraphs = (prefix: string, n: number): string =>
  Array.from(
    { length: n },
    (_, i) =>
      `${prefix} note ${i}: Kestrel Apex sells at $249 in region ${i}. Kestrel Apex beats Leader Flagship, and Leader Flagship trails.`,
  ).join(PARAGRAPH_BREAK);

const smallChunks = (ctx: EngineContext): EngineContext => ({
  ...ctx,
  limits: { ...ctx.limits, chunkTokens: 48, chunkOverlapTokens: 4 },
});

async function runExtraction(ctx: EngineContext, scenarioId: string) {
  await ctx.repos.scenarios.transition(scenarioId, "ingesting", { error: null });
  const chunk = await knowledgeChunkStep(ctx, { scenarioId });
  for (let batch = 1; batch <= chunk.summary.batches; batch++)
    await knowledgeExtractBatchStep(ctx, { scenarioId, batch });
  return {
    chunk: chunk.summary,
    merge: () => knowledgeMergeStep(ctx, { scenarioId, expectedChunks: chunk.summary.chunks }),
  };
}

describe("extract-knowledge staging and retries", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("extracts several seeds across three batches with one staged row per chunk", async () => {
    const ctx = smallChunks(t.ctx);
    const { scenario } = await seedScenario(ctx, { seedText: paragraphs("Seed A", 10) });
    const second = await prepareSeed({ kind: "text", text: paragraphs("Seed B", 10), title: "B" });
    await ctx.repos.seeds.insert({ scenarioId: scenario.id, ...second });

    const run = await runExtraction(ctx, scenario.id);
    const staged = await ctx.repos.knowledge.listStaging(scenario.id);
    const merged = await run.merge();

    expect(run.chunk.batches).toBe(3);
    expect(staged).toHaveLength(run.chunk.chunks);
    expect(new Set(staged.map((r) => r.seedDocumentId)).size).toBe(2);
    expect(merged.summary.chunks).toBe(run.chunk.chunks);
    expect(merged.summary.entities).toBeGreaterThan(0);
  });

  it("skips chunks already staged when a batch step is retried", async () => {
    const { scenario } = await seedScenario(t.ctx);
    const s = scriptedAi(t.ctx);
    await s.ctx.repos.scenarios.transition(scenario.id, "ingesting", { error: null });
    await knowledgeChunkStep(s.ctx, { scenarioId: scenario.id });

    const first = await knowledgeExtractBatchStep(s.ctx, { scenarioId: scenario.id, batch: 1 });
    const retry = await knowledgeExtractBatchStep(s.ctx, { scenarioId: scenario.id, batch: 1 });

    expect(s.count("kg_extract")).toBe(1);
    expect(first.summary).toMatchObject({ chunks: 1, extracted: 1 });
    expect(retry.summary).toMatchObject({ chunks: 1, extracted: 0, items: 0 });
    expect(await t.ctx.repos.knowledge.listStaging(scenario.id)).toHaveLength(1);
  });

  it("stages the chunks that succeeded when one call of a batch fails, and retries only the failed one", async () => {
    const ctx = smallChunks(t.ctx);
    const { scenario } = await seedScenario(ctx, { seedText: paragraphs("Seed", 3) });
    const failing = scriptedAi(ctx, (args, n) =>
      args.purpose === "kg_extract" && n === 2 ? "throw" : "real",
    );
    await ctx.repos.scenarios.transition(scenario.id, "ingesting", { error: null });
    const chunk = await knowledgeChunkStep(ctx, { scenarioId: scenario.id });
    expect(chunk.summary.chunks).toBeGreaterThan(1);

    await expect(
      knowledgeExtractBatchStep(failing.ctx, { scenarioId: scenario.id, batch: 1 }),
    ).rejects.toThrow(UpstreamAiError);
    const after = await ctx.repos.knowledge.listStaging(scenario.id);
    const retry = scriptedAi(ctx);
    await knowledgeExtractBatchStep(retry.ctx, { scenarioId: scenario.id, batch: 1 });

    expect(after).toHaveLength(chunk.summary.chunks - 1);
    expect(retry.count("kg_extract")).toBe(1);
    expect(await ctx.repos.knowledge.listStaging(scenario.id)).toHaveLength(chunk.summary.chunks);
  });

  it("the chunk step clears staging rows left by an earlier extraction", async () => {
    const { scenario, seed } = await seedScenario(t.ctx);
    await t.ctx.repos.knowledge.upsertStaging([
      {
        scenarioId: scenario.id,
        seedDocumentId: seed.id,
        chunkIndex: 7,
        extraction: { entities: [], relations: [], facts: [] },
        model: "mock",
        promptVersion: "kg-extract@1",
      },
    ]);

    await knowledgeChunkStep(t.ctx, { scenarioId: scenario.id });

    expect(await t.ctx.repos.knowledge.listStaging(scenario.id)).toEqual([]);
  });

  it("fails the extraction when every chunk fell back", async () => {
    const { scenario } = await seedScenario(t.ctx);
    const s = scriptedAi(t.ctx, () => "fallback");
    const run = await runExtraction(s.ctx, scenario.id);
    const staged = await t.ctx.repos.knowledge.listStaging(scenario.id);

    expect(staged.map((r) => r.model)).toEqual([FALLBACK_MODEL]);
    await expect(
      knowledgeMergeStep(s.ctx, { scenarioId: scenario.id, expectedChunks: run.chunk.chunks }),
    ).rejects.toMatchObject({
      code: "UPSTREAM_AI",
      details: { reason: "output_invalid" },
    });
    expect(await t.ctx.repos.scenarios.findById(scenario.id)).toMatchObject({
      status: "failed",
      error: { code: "UPSTREAM_AI" },
    });
  });

  it("keeps the graph when only some chunks fell back, and merge fallbacks merge nothing", async () => {
    const ctx = smallChunks(t.ctx);
    const seedText = paragraphs("Seed", 3);
    const { scenario } = await seedScenario(ctx, { seedText });
    const s = scriptedAi(ctx, (args, n) =>
      args.purpose === "kg_merge" || (args.purpose === "kg_extract" && n === 1)
        ? "fallback"
        : "real",
    );

    const run = await runExtraction(s.ctx, scenario.id);
    const merged = await run.merge();

    expect(run.chunk.chunks).toBeGreaterThan(1);
    expect(merged.summary.entities).toBeGreaterThan(0);
    expect(merged.summary.mergedByModel).toBe(0);
  });

  it("asserts the staged row count equals the chunk count", async () => {
    const { scenario } = await seedScenario(t.ctx);
    await runExtraction(t.ctx, scenario.id);

    await expect(
      knowledgeMergeStep(t.ctx, { scenarioId: scenario.id, expectedChunks: 2 }),
    ).rejects.toThrow(InternalError);
  });

  it("finishes a scenario without seeds with an empty graph", async () => {
    const { scenario, seed } = await seedScenario(t.ctx);
    await t.ctx.repos.seeds.remove(seed.id);

    const run = await runExtraction(t.ctx, scenario.id);
    const merged = await run.merge();

    expect(run.chunk).toEqual({ chunks: 0, batches: 0 });
    expect(merged.summary).toMatchObject({ entities: 0, relations: 0, facts: 0, chunks: 0 });
  });

  it("logs kg.truncated when entities exceed maxEntities, with a null subject hint", async () => {
    const ctx = { ...t.ctx, limits: { ...t.ctx.limits, maxEntities: 2 } };
    const { scenario } = await seedScenario(ctx);
    await ctx.repos.scenarios.update(scenario.id, { subjectHint: null });

    const run = await runExtraction(ctx, scenario.id);
    const merged = await run.merge();

    expect(merged.summary.entities).toBe(2);
    expect(merged.events.map((e) => e.code)).toEqual(["kg.truncated"]);
    expect(merged.events[0]?.data).toEqual({ dropped: merged.summary.truncated });
  });

  it("stores relations and facts whose quotes come from the seed text", async () => {
    const { scenario } = await seedScenario(t.ctx);
    await extractKnowledge(t.ctx, scenario.id);
    const graph = await t.ctx.repos.knowledge.listRelations(scenario.id);
    const flat = TEST_SEED_TEXT.replace(/\s+/g, " ");

    expect(graph.length).toBeGreaterThan(0);
    for (const r of graph)
      for (const source of r.sourceRefs) expect(flat).toContain(source.quote.replace(/\s+/g, " "));
  });
});
