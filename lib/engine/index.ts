// lib/engine/index.ts — the only entry point for app/, features/ and lib/jobs (ARCHITECTURE §4.2, FOLDER_STRUCTURE §6)
import { getDb } from "@/lib/db/client";
import type { PanelQuestion } from "@/lib/engine/schemas";

import { buildEngineContext, type EngineContext } from "./context";
import { estimatePanelCost } from "./interview/panel";

export { buildEngineContext, isMockMode, type DomainEvent, type EngineContext, type EngineLimits, type EngineStep, type Json, type StepResult } from "./context";
export { stepNames } from "./calls";
// Seeds, knowledge and worlds
export { prepareSeed, type PreparedSeed, type SeedSource } from "./scenarios/seeds";
export { failExtraction, knowledgeChunkStep, knowledgeExtractBatchStep, knowledgeFinalizeStep, knowledgeMergeStep, type MergeSummary } from "./knowledge/extract";
export { repairPopulationSpec, type SpecRepair } from "./population/repair";
export { populationSpecStep } from "./population/spec";
export { failWorld, finalizeWorldStep } from "./population/world";
export { agentsBatchStep } from "./agents/build";
export { seedPostsStep, socialGraphStep, type GraphSummary } from "./social-graph/steps";
// Runs
// The run page expands a schedule into round windows (addendum "UI T4.4 + T4.5": `expandSchedule`).
export { roundWindows, roundWindows as expandSchedule, scheduleDays, scheduleHours, simLabel, type RoundWindow } from "./rounds/schedule";
export { stepWarningSink, type WarningReport } from "./ledger";
export { defaultRunEvents, roundEventsStep, type RunEventDraft, type RunEventDraft as DefaultRunEvent } from "./rounds/events";
export { roundBatchStep } from "./rounds/batch";
export { roundSettleStep } from "./rounds/settle";
export { roundNarrativesStep } from "./narratives";
export { initRunStep } from "./runs/init";
export { failRun, finalizeRunStep } from "./runs/finalize";
export { computeGroupAggregate, recomputeGroupStatus, type GroupTransition } from "./runs/group-status";
export { cancelRunGroup, resumeRunGroup } from "./runs/control";
export { estimateRunGroup, estimateRunGroupForSize } from "./runs/estimate";
export { isStopped, type DispatchFence, type StopReason } from "./runs/gates";
// Reports
export { buildChartTables, type ChartTable, type ChartTables } from "./report/charts";
export { insertQueuedReport, newReportRow, pendingSections } from "./report/template";
export { evidencePackStep } from "./report/evidence";
export { sectionPlan, sectionStep } from "./report/sections";
export { summaryStep } from "./report/summary";
export { assembleStep, failReport } from "./report/assemble";
export { renderReportMarkdown } from "./report/markdown";
// Interviews and examples
export { estimatePanelCost } from "./interview/panel";
export { failPanel, nextPanelOrdinal, panelAggregateStep, panelBatches, panelBatchStep, resolvePanelAgents } from "./interview/panel-steps";
export { answerInterview, CHAT_STEP_ID } from "./interview/chat";
export { CHAT_ERROR_TEXT } from "@/lib/ai/stream";
export { exampleDef, exampleRunGroups, exampleSeed, loadExample, loadExamples, type ExampleRunGroupDraft } from "./examples/load";

/** ARCHITECTURE §7.3 on the process-wide database: one context, and so one AI client, per request or job execution (Lane A note 1). */
export async function createEngineContext(): Promise<EngineContext> {
  return buildEngineContext({ db: await getDb() });
}

/** Phase 3 §1.3's spelling of the panel estimate (addendum G4: `estimatePanelCost(questions, agentCount)`). */
export function estimatePanel(input: { readonly agents: number; readonly questions: readonly PanelQuestion[] }): { readonly calls: number; readonly usd: number } {
  return estimatePanelCost(input.questions, input.agents);
}
