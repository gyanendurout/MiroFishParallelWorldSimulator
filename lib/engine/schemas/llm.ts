import type { z } from "zod";

import { PersonaBatchLLMSchema, SeedPostBatchLLMSchema } from "./agent";
import type { LlmPurpose } from "./enums";
import { PanelAnswersLLMSchema, PanelMappingLLMSchema } from "./interview";
import { KgExtractionLLMSchema, MergeDecisionsLLMSchema } from "./knowledge";
import { NarrativeSetLLMSchema } from "./narrative";
import { PopulationSpecLLMSchema } from "./population";
import { ReportSectionDraftLLMSchema, ReportSummaryLLMSchema } from "./report";
import { AgentTurnLLMSchema, MemorySummaryLLMSchema } from "./turn";

/** Wire schema per structured purpose (ENGINE.md section 0.3); interview_chat is streamed text. */
export const LLM_SCHEMAS = {
  kg_extract: KgExtractionLLMSchema,
  kg_merge: MergeDecisionsLLMSchema,
  population_spec: PopulationSpecLLMSchema,
  persona_batch: PersonaBatchLLMSchema,
  seed_posts: SeedPostBatchLLMSchema,
  agent_turn: AgentTurnLLMSchema,
  memory_summary: MemorySummaryLLMSchema,
  narratives: NarrativeSetLLMSchema,
  report_section: ReportSectionDraftLLMSchema,
  report_summary: ReportSummaryLLMSchema,
  panel_answer: PanelAnswersLLMSchema,
  panel_map: PanelMappingLLMSchema,
} as const satisfies Record<Exclude<LlmPurpose, "interview_chat">, z.ZodType>;

export type StructuredPurpose = keyof typeof LLM_SCHEMAS;
export type LlmOutput<P extends StructuredPurpose> = z.infer<(typeof LLM_SCHEMAS)[P]>;
