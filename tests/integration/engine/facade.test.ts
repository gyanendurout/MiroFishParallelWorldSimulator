// tests/integration/engine/facade.test.ts
import { describe, expect, it } from "vitest";

import * as engine from "@/lib/engine";
import type { ActorRole, EventAuthorKind, PanelQuestion, Platform, WorldVars } from "@/lib/engine/schemas";

/** Phase 3 §1.3's DefaultRunEvent: the facade's draft must be assignable to it (checked by pnpm typecheck). */
type Phase3DefaultRunEvent = {
  readonly day: number; readonly time: string; readonly authorKind: EventAuthorKind; readonly platform: Platform; readonly authorRole?: ActorRole;
  readonly communitySlug?: string; readonly title: string; readonly content: string; readonly variables?: WorldVars; readonly aboutSubject?: boolean;
};
export const asPhase3Event = (e: engine.DefaultRunEvent): Phase3DefaultRunEvent => e;

// Phase 3 §1.3 + addendum (G4, G8, G13, G14) + what lib/jobs needs (ARCHITECTURE §4.2: the facade is the only entry point).
const FUNCTIONS = [
  "createEngineContext", "buildEngineContext", "isMockMode", "prepareSeed", "repairPopulationSpec", "scheduleHours", "defaultRunEvents", "estimateRunGroup", "estimateRunGroupForSize",
  "computeGroupAggregate", "recomputeGroupStatus", "cancelRunGroup", "resumeRunGroup", "renderReportMarkdown", "buildChartTables", "newReportRow", "insertQueuedReport", "pendingSections",
  "sectionPlan", "resolvePanelAgents", "estimatePanel", "estimatePanelCost", "answerInterview", "loadExample", "loadExamples", "exampleRunGroups", "exampleSeed", "exampleDef",
  "knowledgeChunkStep", "knowledgeExtractBatchStep", "knowledgeMergeStep", "knowledgeFinalizeStep", "failExtraction",
  "populationSpecStep", "agentsBatchStep", "socialGraphStep", "seedPostsStep", "finalizeWorldStep", "failWorld",
  "initRunStep", "roundEventsStep", "roundBatchStep", "roundSettleStep", "roundNarrativesStep", "finalizeRunStep", "failRun",
  "evidencePackStep", "sectionStep", "summaryStep", "assembleStep", "failReport", "panelBatches", "panelBatchStep", "panelAggregateStep", "failPanel",
] as const;

const QUESTIONS: PanelQuestion[] = [{ id: "q-gg", type: "price_gg", text: "How likely are you to buy it at $X?", prices: [199, 249, 299], choiceMode: "single" }];

describe("lib/engine facade", () => {
  it.each(FUNCTIONS)("exports %s", (name) => {
    expect(typeof engine[name]).toBe("function");
  });

  it("exports the step names shared by both drivers and the Phase 3 spelling of the panel estimate", () => {
    expect([engine.stepNames.roundBatch(7, 2), engine.stepNames.section("verdict"), engine.stepNames.panelBatch(1)]).toEqual(["round-07-batch-02", "section-verdict", "batch-01"]);
    expect(engine.estimatePanel({ agents: 12, questions: QUESTIONS })).toEqual(engine.estimatePanelCost(QUESTIONS, 12));
  });

  it("exports the chat constants the interview route needs (T3.3)", () => {
    expect([typeof engine.CHAT_ERROR_TEXT, engine.CHAT_STEP_ID]).toEqual(["string", "route:/api/interviews"]);
  });
});
