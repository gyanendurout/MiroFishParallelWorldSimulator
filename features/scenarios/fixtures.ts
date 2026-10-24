/**
 * TEMPORARY fixtures (USE_FIXTURES=1; removed in T4.7.5). Ids start with `fx-` (PD-16) so Lane B's actions reject
 * them once they exist. Times are fixed so screenshots are stable relative to the fixture clock below.
 */
import type { ScenarioSummaryDto } from "@/lib/engine/schemas/dto";

/** The clock pages use in fixture mode, so relative times ("12 min ago") never drift between screenshots. */
export const FIXTURE_NOW = Date.parse("2026-10-18T14:32:00Z");

export const dashboardFixture: readonly ScenarioSummaryDto[] = [
  {
    id: "fx-scn-paddle",
    title: "Kestrel Apex Foam at $219",
    question: "How will the pickleball community react to our new foam paddle at $219?",
    template: "launch_pricing",
    status: "ready",
    costUsd: 1.96,
    totalCostUsd: 1.96,
    runGroupCount: 1,
    lastRunAt: null,
    worldStatus: "ready",
    updatedAt: "2026-10-18T14:30:00Z",
    lastRunGroup: { id: "fx-grp-219", label: "$219", status: "running", completedAt: null },
    exampleKey: null,
  },
  {
    id: "fx-scn-tagline",
    title: "Tagline test",
    question:
      "Which tagline lands better with club players: “Spin, unlocked” or “Built for the kitchen”?",
    template: "message_test",
    status: "ready",
    costUsd: 4.1,
    totalCostUsd: 4.1,
    runGroupCount: 1,
    lastRunAt: null,
    worldStatus: "ready",
    updatedAt: "2026-10-17T16:05:00Z",
    lastRunGroup: {
      id: "fx-grp-tag",
      label: "Spin, unlocked",
      status: "completed",
      completedAt: "2026-10-17T16:05:00Z",
    },
    exampleKey: "ex2-tagline",
  },
  {
    id: "fx-scn-recall",
    title: "Recall note leak",
    question:
      "If the recall note for the Vantage edge guard leaks before we announce it, how fast does trust drop?",
    template: "pr_crisis",
    status: "draft",
    costUsd: 0,
    totalCostUsd: 0,
    runGroupCount: 0,
    lastRunAt: null,
    worldStatus: null,
    updatedAt: "2026-10-12T09:40:00Z",
    lastRunGroup: null,
    exampleKey: null,
  },
  {
    id: "fx-scn-rival",
    title: "Rival price cut",
    question:
      "What happens to our share of voice if a rival drops its flagship paddle to $149 next month?",
    template: "competitor_move",
    status: "ready",
    costUsd: 0.62,
    totalCostUsd: 0.62,
    runGroupCount: 1,
    lastRunAt: null,
    worldStatus: "ready",
    updatedAt: "2026-10-15T11:20:00Z",
    lastRunGroup: { id: "fx-grp-rival", label: "$149 cut", status: "failed", completedAt: null },
    exampleKey: null,
  },
];
