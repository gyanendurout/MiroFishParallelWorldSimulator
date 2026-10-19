// tests/integration/contracts/phase1.test.ts
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createLlmCallRecorder } from "@/lib/ai/calls";
import {
  costOf,
  meanCost,
  PRICE_TABLE_VERSION,
  priceFor,
  projectBatchCost,
  wouldExceedCap,
} from "@/lib/ai/cost";
import { mockChatAnswer, mockSeedKey } from "@/lib/ai/mock";
import { createModelResolver, providerOptionsFor, toSystemMessages } from "@/lib/ai/provider";
import { classifyError } from "@/lib/ai/retry";
import { createAiClient } from "@/lib/ai/structured";
import { getEnv } from "@/lib/config/env";
import { STEP_BUDGET_S } from "@/lib/config/limits";
import {
  acceptsSampling,
  modelForRole,
  PURPOSE_SETTINGS,
  temperatureFor,
} from "@/lib/config/models";
import { getDb } from "@/lib/db/client";
import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { seedTextStats } from "@/lib/db/repositories/seed-documents";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import * as schemas from "@/lib/engine/schemas";
import { chunkDocuments } from "@/lib/ingest/chunk";
import { parseDocument } from "@/lib/ingest/parse";
import { validateUpload } from "@/lib/ingest/upload";
import { fetchUrlSafely } from "@/lib/ingest/url-fetch";
import { dispatchQueuedRuns } from "@/lib/jobs/dispatch";
import { InlineDriver } from "@/lib/jobs/drivers/inline";
import { MAX_PROVIDER_RETRY_AFTER_S, toInngestFunction } from "@/lib/jobs/drivers/inngest";
import { eventIds, jobEvent } from "@/lib/jobs/events";
import { createProgressReporter, progressFor } from "@/lib/jobs/progress";
import * as templates from "@/lib/templates";
import {
  ConflictError,
  LimitExceededError,
  NotFoundError,
  UpstreamAiError,
  ValidationError,
} from "@/lib/utils/errors";
import { newId } from "@/lib/utils/ids";
import { createLogger } from "@/lib/utils/logger";
import { createRng, cyrb128, streamKey } from "@/lib/utils/rng";

/** The registry keys Phase 2 calls (Phase 1 hand-off as amended by the addendum; T1.7 Part D adds the two seed-copy keys). */
const REPOSITORY_KEYS: Readonly<Record<string, readonly string[]>> = {
  scenarios: ["insert", "findById", "findByExampleKey", "transition"],
  seeds: ["insert", "listByScenario", "markExtracted"],
  knowledge: ["replace", "listEntities", "listFacts"],
  worlds: ["insert", "findById", "update", "addCost", "transition", "clearPopulation"],
  agents: ["upsertMany", "listByWorld", "findByIds", "insertFollows", "listFollows"],
  communities: ["upsertMany", "listByWorld"],
  runGroups: ["createWithReplicas", "findById", "update", "recomputeStatus"],
  runs: [
    "findById",
    "findHeader",
    "listByGroup",
    "update",
    "transition",
    "mergeProgress",
    "addCost",
    "claimDispatchSlots",
    "listDispatchedQueued",
  ],
  runEvents: ["listByGroup"],
  runRounds: ["insertPending", "update", "listRange"],
  agentStates: ["upsertMany", "listByRound", "historyOf"],
  narratives: ["replaceRound", "listByRun"],
  posts: [
    "upsertMany",
    "listInRounds",
    "upsertReactions",
    "upsertExposures",
    "recountCounters",
    "setHotScores",
    "listTemplates",
    "materializeSeeds",
  ],
  reports: [
    "insert",
    "findById",
    "findHeader",
    "listByScenario",
    "update",
    "setProgress",
    "upsertSection",
    "transition",
  ],
  interviews: [
    "insert",
    "findById",
    "findHeader",
    "listByScenario",
    "listByRunGroup",
    "appendTurns",
    "update",
    "setProgress",
    "transition",
  ],
  llmCalls: ["insertMany", "sumByRun"],
  jobEvents: ["appendStatus", "list"],
};

const SCHEMA_NAMES = [
  "KgExtractionSchema",
  "KgExtractionLLMSchema",
  "MergeDecisionsSchema",
  "MergeDecisionsLLMSchema",
  "PopulationSpecSchema",
  "PopulationSpecLLMSchema",
  "NormalizedPopulationSpecSchema",
  "PersonaBatchSchema",
  "PersonaBatchLLMSchema",
  "SeedPostBatchSchema",
  "SeedPostBatchLLMSchema",
  "AgentTurnSchema",
  "AgentTurnLLMSchema",
  "NormalizedAgentTurnSchema",
  "MemorySummarySchema",
  "MemorySummaryLLMSchema",
  "GroupAggregateSchema",
  "NarrativeSetSchema",
  "NarrativeSetLLMSchema",
  "ReportSectionSchema",
  "ReportSectionDraftLLMSchema",
  "ReportSummarySchema",
  "ReportSummaryLLMSchema",
  "PredictionSchema",
  "VerdictSchema",
  "VerdictInputsSchema",
  "EvidencePackSchema",
  "PanelAnswersSchema",
  "PanelAnswersLLMSchema",
  "PanelMappingSchema",
  "PanelMappingLLMSchema",
  "PanelResultsSchema",
  "PsmResultSchema",
  "GgResultSchema",
  "QuestionResultSchema",
  "LLM_SCHEMAS",
  "SCALAR_METRIC_KEYS",
  "SEGMENT_METRIC_KEYS",
  "VERDICT_LABELS",
  "NormalizationError",
  "normalizeKgExtraction",
  "normalizeMergeDecisions",
  "normalizePopulationSpec",
  "normalizePersonaBatch",
  "normalizeHandle",
  "normalizeSeedPostBatch",
  "normalizeAgentTurn",
  "normalizeMemorySummary",
  "normalizeNarrativeSet",
  "normalizeReportSection",
  "normalizeCharts",
  "normalizeReportSummary",
  "normalizePanelAnswers",
  "normalizePanelMapping",
  // T1.7 renames and the defaults-free settings patch (addendum, Phase 1 exit)
  "SCENARIO_TEMPLATE_IDS",
  "REPORT_TEMPLATE_IDS",
  "RUN_PRESET_IDS",
  "ScenarioSettingsBaseSchema",
  "ScenarioSettingsPatchSchema",
] as const;

const TEMPLATE_NAMES = [
  "EXAMPLES",
  "exampleByKey",
  "REPORT_TEMPLATES",
  "scenarioTemplate",
  "scenarioTemplateDefaults",
  "SEGMENT_LIBRARY",
  "DEFAULT_LIBRARY_SHARES",
  "ACTOR_OVERLAY",
  "actorOverlayCount",
  "RUN_PRESETS",
  "ROUND_SCHEDULES",
  "FIRST_ROUND_START_MINUTE",
  "SYNTHETIC_EVIDENCE_LABEL",
  "EVIDENCE_GRADE_LABEL",
  "MOCK_MODE_LABEL",
] as const;

describe("Phase 1 contract (§1)", () => {
  let t: TestDatabase;
  let repos: Repositories;
  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterAll(async () => t.close());

  it("exposes every function Phase 2 calls, with the documented settings", () => {
    const fns = [
      createLlmCallRecorder,
      costOf,
      meanCost,
      priceFor,
      projectBatchCost,
      wouldExceedCap,
      mockChatAnswer,
      mockSeedKey,
      createModelResolver,
      providerOptionsFor,
      toSystemMessages,
      classifyError,
      createAiClient,
      getEnv,
      acceptsSampling,
      modelForRole,
      temperatureFor,
      getDb,
      seedTextStats,
      chunkDocuments,
      parseDocument,
      validateUpload,
      fetchUrlSafely,
      dispatchQueuedRuns,
      toInngestFunction,
      jobEvent,
      createProgressReporter,
      progressFor,
      newId,
      createLogger,
      createRng,
      cyrb128,
      streamKey,
    ];
    expect(fns.every((fn) => typeof fn === "function")).toBe(true);
    expect([
      typeof InlineDriver.prototype.drain,
      typeof InlineDriver.prototype.failOnce,
      typeof eventIds.runReplica,
    ]).toEqual(["function", "function", "function"]);
    expect([
      PRICE_TABLE_VERSION,
      STEP_BUDGET_S,
      PURPOSE_SETTINGS.agent_turn.maxOutputTokens,
      temperatureFor(getEnv(), "agent_turn"),
      acceptsSampling("claude-haiku-5-5"),
    ]).toEqual(["anthropic-2026-10-18", 120, 700, 0.9, false]);
    expect(MAX_PROVIDER_RETRY_AFTER_S).toBe(300);
    expect(mockSeedKey(7, "agent_turn", 3, 12)).toBe("pws:7:mock:agent_turn:3:12");
    const env = getEnv();
    expect([
      env.AI_PROVIDER,
      env.MAX_REPLICA_COST_USD,
      env.MAX_RUN_GROUP_COST_USD,
      env.MAX_CONCURRENT_RUNS,
      env.DEFAULT_MAX_ACTIVE_PER_ROUND,
    ]).toEqual(["mock", 2, 10, 3, 40]);
    for (const E of [
      ConflictError,
      LimitExceededError,
      NotFoundError,
      UpstreamAiError,
      ValidationError,
    ])
      expect(typeof E).toBe("function");
  });

  it("exposes every schema and normalizer Phase 2 parses with", () => {
    for (const name of SCHEMA_NAMES) expect(schemas, name).toHaveProperty(name);
  });

  it("registers every repository function Phase 2 uses", () => {
    const registry = repos as unknown as Record<string, Record<string, unknown>>;
    expect(typeof repos.transaction).toBe("function");
    for (const [aggregate, keys] of Object.entries(REPOSITORY_KEYS)) {
      for (const key of keys)
        expect(typeof registry[aggregate]?.[key], `${aggregate}.${key}`).toBe("function");
    }
  });

  it("has the T1.7 Part D column, check and index in the database", async () => {
    const query = async (text: ReturnType<typeof sql>) =>
      ((await t.db.execute(text)) as unknown as { rows: Record<string, unknown>[] }).rows;
    expect(
      await query(
        sql`select data_type, column_default from information_schema.columns where table_name = 'posts' and column_name = 'base_like_count'`,
      ),
    ).toEqual([{ data_type: "smallint", column_default: "0" }]);
    expect(
      await query(sql`select conname from pg_constraint where conname = 'posts_origin_ck'`),
    ).toEqual([{ conname: "posts_origin_ck" }]);
    expect(
      await query(
        sql`select indexname from pg_indexes where indexname = 'llm_calls_real_created_idx'`,
      ),
    ).toEqual([{ indexname: "llm_calls_real_created_idx" }]);
  });

  it("exposes the template data Phase 2 reads", () => {
    for (const name of TEMPLATE_NAMES) expect(templates, name).toHaveProperty(name);
    expect([
      templates.EXAMPLES.length,
      templates.SEGMENT_LIBRARY.length,
      templates.ACTOR_OVERLAY.length,
      templates.actorOverlayCount(12),
      templates.RUN_PRESETS.standard.size,
    ]).toEqual([3, 8, 12, 4, 80]);
  });
});
