import type { StructuredPurpose } from "@/lib/engine/schemas/llm";
import type { Rng } from "@/lib/utils/rng";

import type * as C from "./contexts";
import { mockNarratives, mockReportSection, mockReportSummary } from "./generators/analysis";
import { mockKgExtract, mockKgMerge } from "./generators/knowledge";
import { mockPanelAnswer, mockPanelMap } from "./generators/panel";
import { mockAgentTurn, mockMemorySummary } from "./generators/turn";
import { mockPersonaBatch, mockPopulationSpec, mockSeedPosts } from "./generators/world";

export type * from "./contexts";
export { mockChatAnswer, panelValues } from "./generators/panel";
export { mockSeedKey } from "./seeded";

/**
 * structuredCall routes here when AI_PROVIDER=mock (ENGINE.md section 19). The result satisfies the
 * purpose's wire schema and then goes through the same normalisation and strict validation as live
 * output. `context` must be the purpose's mock context type (lib/ai/mock/contexts.ts).
 */
export function mockGenerate(purpose: StructuredPurpose, context: unknown, rng: Rng): unknown {
  switch (purpose) {
    case "kg_extract":
      return mockKgExtract(context as C.KgExtractMock);
    case "kg_merge":
      return mockKgMerge(context as C.KgMergeMock);
    case "population_spec":
      return mockPopulationSpec(context as C.PopulationSpecMock);
    case "persona_batch":
      return mockPersonaBatch(context as C.PersonaBatchMock, rng);
    case "seed_posts":
      return mockSeedPosts(context as C.SeedPostsMock, rng);
    case "agent_turn":
      return mockAgentTurn(context as C.AgentTurnMock, rng);
    case "memory_summary":
      return mockMemorySummary(context as C.MemorySummaryMock);
    case "narratives":
      return mockNarratives(context as C.NarrativesMock);
    case "report_section":
      return mockReportSection(context as C.ReportSectionMock);
    case "report_summary":
      return mockReportSummary(context as C.ReportSummaryMock);
    case "panel_answer":
      return mockPanelAnswer(context as C.PanelAnswerMock);
    case "panel_map":
      return mockPanelMap(context as C.PanelMapMock);
  }
}
