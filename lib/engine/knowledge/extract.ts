// lib/engine/knowledge/extract.ts
import { mockSeedKey } from "@/lib/ai/mock";
import {
  buildMergePrompt,
  PROMPT_VERSION as MERGE_VERSION,
  type MergeSide,
} from "@/lib/ai/prompts/kg-merge";
import {
  buildExtractionPrompt,
  PROMPT_VERSION as EXTRACT_VERSION,
} from "@/lib/ai/prompts/kg-extract";
import type { KgChunkExtractionRecord, ScenarioRecord, SeedRecord } from "@/lib/db/repositories";
import {
  KgExtractionLLMSchema,
  KgExtractionSchema,
  MergeDecisionsLLMSchema,
  MergeDecisionsSchema,
  normalizeKgExtraction,
  normalizeMergeDecisions,
  type KgExtraction,
} from "@/lib/engine/schemas";
import { chunkDocuments, type TextChunk } from "@/lib/ingest/chunk";
import { newId } from "@/lib/utils/ids";

import { callSettings, modelLabel, stepNames } from "../calls";
import { MERGE } from "../constants";
import { domainEvent, stepResult, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import {
  buildGraph,
  planMerge,
  type EntityMention,
  type FactMention,
  type GraphBuild,
  type MergePlan,
  type RelationMention,
} from "./merge";

const EMPTY: KgExtraction = { entities: [], relations: [], facts: [] };
type Located = {
  readonly doc: SeedRecord;
  readonly chunk: TextChunk;
  readonly globalIndex: number;
};
export type MergeSummary = {
  entities: number;
  relations: number;
  facts: number;
  truncated: number;
  mergedByRule: number;
  mergedByModel: number;
  chunks: number;
};

async function loadChunks(ctx: EngineContext, scenarioId: string): Promise<Located[]> {
  const docs = await ctx.repos.seeds.listByScenario(scenarioId);
  const byId = new Map(docs.map((d) => [d.id, d]));
  const chunks = chunkDocuments(
    docs.map((d) => ({ id: d.id, text: d.contentText })),
    { chunkTokens: ctx.limits.chunkTokens, overlapTokens: ctx.limits.chunkOverlapTokens },
  );
  return chunks.map((chunk, globalIndex) => ({
    doc: must(byId.get(chunk.seedDocumentId), "Seed document"),
    chunk,
    globalIndex,
  }));
}

const scenarioRef = (s: ScenarioRecord) => ({
  scenarioId: s.id,
  refType: "scenario" as const,
  refId: s.id,
});

export const knowledgeChunkStep: EngineStep<
  { scenarioId: string },
  { chunks: number; batches: number }
> = async (ctx, { scenarioId }) => {
  must(await ctx.repos.scenarios.findById(scenarioId), "Scenario");
  await ctx.repos.knowledge.clearStaging(scenarioId);
  const chunks = (await loadChunks(ctx, scenarioId)).length;
  return stepResult({ chunks, batches: Math.ceil(chunks / MERGE.chunksPerStep) }, [], {
    phase: "chunk",
    done: 0,
    total: chunks,
    message: `${chunks} chunks`,
  });
};

async function extractChunk(
  ctx: EngineContext,
  scenario: ScenarioRecord,
  c: Located,
  stepId: string,
) {
  const prompt = buildExtractionPrompt({
    question: scenario.question,
    documentTitle: c.doc.title,
    chunkIndex: c.chunk.index,
    chunkText: c.chunk.text,
  });
  const result = await ctx.ai.structured({
    ...callSettings(ctx.env, "kg_extract"),
    signal: ctx.signal,
    purpose: "kg_extract",
    promptVersion: EXTRACT_VERSION,
    llmSchema: KgExtractionLLMSchema,
    schema: KgExtractionSchema,
    normalize: (raw) => normalizeKgExtraction(raw, { chunkText: c.chunk.text }),
    instructions: prompt.instructions,
    prompt: prompt.prompt,
    fallback: () => EMPTY,
    ref: scenarioRef(scenario),
    stepId,
    mockContext: prompt.mock,
    mockSeedKey: mockSeedKey(scenario.seed, "kg_extract", 0, c.globalIndex),
  });
  return { located: c, extraction: result.value };
}

export const knowledgeExtractBatchStep: EngineStep<
  { scenarioId: string; batch: number },
  { chunks: number; items: number }
> = async (ctx, { scenarioId, batch }) => {
  const scenario = must(await ctx.repos.scenarios.findById(scenarioId), "Scenario");
  const all = await loadChunks(ctx, scenarioId);
  const slice = all.slice((batch - 1) * MERGE.chunksPerStep, batch * MERGE.chunksPerStep);
  const results = await Promise.all(
    slice.map((c) => extractChunk(ctx, scenario, c, stepNames.extractBatch(batch))),
  );
  await ctx.repos.knowledge.upsertStaging(
    results.map((r) => ({
      scenarioId,
      seedDocumentId: r.located.doc.id,
      chunkIndex: r.located.chunk.index,
      extraction: r.extraction,
      model: modelLabel(ctx, "analyst"),
      promptVersion: EXTRACT_VERSION,
    })),
  );
  const items = results.reduce(
    (s, r) =>
      s + r.extraction.entities.length + r.extraction.relations.length + r.extraction.facts.length,
    0,
  );
  return stepResult({ chunks: slice.length, items }, [], {
    phase: "extract",
    done: Math.min(all.length, batch * MERGE.chunksPerStep),
    total: all.length,
  });
};

function toMentions(
  staged: readonly KgChunkExtractionRecord[],
  docOrder: ReadonlyMap<string, number>,
) {
  const rows = staged.toSorted(
    (a, b) =>
      (docOrder.get(a.seedDocumentId) ?? 0) - (docOrder.get(b.seedDocumentId) ?? 0) ||
      a.chunkIndex - b.chunkIndex,
  );
  const entities: EntityMention[] = [];
  const relations: RelationMention[] = [];
  const facts: FactMention[] = [];
  for (const row of rows) {
    const ref = (quote: string) => ({
      seedDocumentId: row.seedDocumentId,
      chunkIndex: row.chunkIndex,
      quote,
    });
    const order = docOrder.get(row.seedDocumentId) ?? 0;
    row.extraction.entities.forEach((e, pos) =>
      entities.push({ ...e, ref: ref(e.quote), order: [order, row.chunkIndex, pos] }),
    );
    row.extraction.relations.forEach((r) => relations.push({ ...r, ref: ref(r.quote) }));
    row.extraction.facts.forEach((f) => facts.push({ ...f, ref: ref(f.quote) }));
  }
  return { entities, relations, facts };
}

/** Analyst pair decisions, ≤ 40 pairs per call numbered 0..n−1 within the call, mapped back to the plan's pair numbers. */
async function askAnalyst(
  ctx: EngineContext,
  scenario: ScenarioRecord,
  plan: MergePlan,
): Promise<Set<number>> {
  const byKey = new Map(plan.clusters.map((c) => [c.key, c]));
  const side = (key: string): MergeSide => {
    const c = must(byKey.get(key), `Cluster ${key}`);
    return {
      name: c.mentions[0]?.name ?? c.normalizedName,
      normalizedName: c.normalizedName,
      type: c.type,
      aliases: [...new Set(c.mentions.flatMap((m) => m.aliases))],
    };
  };
  const batches = Array.from(
    { length: Math.ceil(plan.askPairs.length / MERGE.pairsPerCall) },
    (_, i) => plan.askPairs.slice(i * MERGE.pairsPerCall, (i + 1) * MERGE.pairsPerCall),
  );
  const results = await Promise.all(
    batches.map(async (pairs, i) => {
      const prompt = buildMergePrompt({
        pairs: pairs.map((p) => ({ a: side(p.a), b: side(p.b) })),
      });
      const result = await ctx.ai.structured({
        ...callSettings(ctx.env, "kg_merge"),
        signal: ctx.signal,
        purpose: "kg_merge",
        promptVersion: MERGE_VERSION,
        llmSchema: MergeDecisionsLLMSchema,
        schema: MergeDecisionsSchema,
        normalize: (raw) => normalizeMergeDecisions(raw, { pairCount: pairs.length }),
        instructions: prompt.instructions,
        prompt: prompt.prompt,
        fallback: () => ({ decisions: [] }),
        ref: scenarioRef(scenario),
        stepId: stepNames.mergeEntities,
        mockContext: prompt.mock,
        mockSeedKey: mockSeedKey(scenario.seed, "kg_merge", 0, i),
      });
      return result.value.decisions.filter((d) => d.same).flatMap((d) => pairs[d.pair]?.pair ?? []);
    }),
  );
  return new Set(results.flat());
}

function graphRows(graph: GraphBuild, model: string) {
  return {
    entities: graph.entities.map((e) => ({
      id: e.id,
      name: e.name,
      normalizedName: e.normalizedName,
      type: e.type,
      aliases: [...e.aliases],
      description: e.description,
      mentions: e.mentions,
      salience: e.salience,
      sourceRefs: [...e.sourceRefs],
      model,
      promptVersion: EXTRACT_VERSION,
    })),
    relations: graph.relations.map((r) => ({
      id: newId(),
      sourceEntityId: r.sourceId,
      targetEntityId: r.targetId,
      type: r.type,
      description: r.description,
      weight: r.weight,
      sourceRefs: [...r.sourceRefs],
    })),
    facts: graph.facts.map((f) => ({
      id: newId(),
      statement: f.statement,
      entityIds: [...f.entityIds],
      seedDocumentId: f.ref.seedDocumentId,
      chunkIndex: f.ref.chunkIndex,
      quote: f.quote,
      confidence: f.confidence,
      salience: f.salience,
    })),
  };
}

export const knowledgeMergeStep: EngineStep<{ scenarioId: string }, MergeSummary> = async (
  ctx,
  { scenarioId },
) => {
  const scenario = must(await ctx.repos.scenarios.findById(scenarioId), "Scenario");
  const [staged, docs] = await Promise.all([
    ctx.repos.knowledge.listStaging(scenarioId),
    ctx.repos.seeds.listByScenario(scenarioId),
  ]);
  const mentions = toMentions(staged, new Map(docs.map((d, i) => [d.id, i])));
  const plan = planMerge(mentions.entities);
  const same = await askAnalyst(ctx, scenario, plan);
  const graph = buildGraph({
    plan,
    sameDecisions: same,
    relations: mentions.relations,
    facts: mentions.facts,
    focusText: `${scenario.question} ${scenario.subjectHint ?? ""}`,
    maxEntities: ctx.limits.maxEntities,
    newId,
  });
  await ctx.repos.knowledge.replace(scenarioId, graphRows(graph, modelLabel(ctx, "analyst")));
  const events =
    graph.truncated > 0
      ? [
          domainEvent(
            "warn",
            "kg.truncated",
            `${graph.truncated} low-salience entities were dropped`,
            { dropped: graph.truncated },
          ),
        ]
      : [];
  const summary: MergeSummary = {
    entities: graph.entities.length,
    relations: graph.relations.length,
    facts: graph.facts.length,
    truncated: graph.truncated,
    mergedByRule: graph.mergedByRule,
    mergedByModel: graph.mergedByModel,
    chunks: staged.length,
  };
  return stepResult(summary, events, { phase: "merge", done: 1, total: 1 });
};

/** knowledge_stats.costUsd is the scenario's ledger (D49: every extract and merge attempt, of every extraction). */
export const knowledgeFinalizeStep: EngineStep<
  { scenarioId: string; merge: MergeSummary },
  { status: "ready" }
> = async (ctx, { scenarioId, merge }) => {
  must(await ctx.repos.scenarios.findById(scenarioId), "Scenario");
  const now = ctx.clock.now();
  const [docs, spend] = await Promise.all([
    ctx.repos.seeds.listByScenario(scenarioId),
    ctx.repos.llmCalls.sumByRef({ refType: "scenario", refId: scenarioId }),
  ]);
  const knowledgeStats = {
    documents: docs.length,
    chunks: merge.chunks,
    entities: merge.entities,
    relations: merge.relations,
    facts: merge.facts,
    truncatedEntities: merge.truncated,
    mergedByRule: merge.mergedByRule,
    mergedByModel: merge.mergedByModel,
    extractedAt: now.toISOString(),
    costUsd: Number(spend.costUsd.toFixed(6)),
  };
  await ctx.repos.transaction(async (tx) => {
    await tx.scenarios.transition(scenarioId, "ready", {
      knowledgeStale: false,
      error: null,
      knowledgeStats,
      progress: { phase: "finalize", done: 1, total: 1, updatedAt: now.toISOString() },
    });
    await tx.seeds.markExtracted(scenarioId, now);
    await tx.knowledge.clearStaging(scenarioId);
  });
  return stepResult({ status: "ready" });
};

/** onFailure of extract-knowledge (DM §8.1): the scenario becomes failed with ErrorInfo (a scenario.status event). */
export async function failExtraction(
  ctx: EngineContext,
  input: { scenarioId: string; error: { code: string; message: string } },
): Promise<void> {
  const scenario = await ctx.repos.scenarios.findById(input.scenarioId);
  if (scenario?.status !== "ingesting") return;
  await ctx.repos.scenarios.transition(input.scenarioId, "failed", {
    error: {
      code: input.error.code,
      message: input.error.message,
      at: ctx.clock.now().toISOString(),
    },
  });
}
