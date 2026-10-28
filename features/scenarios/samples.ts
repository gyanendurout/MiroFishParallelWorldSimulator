/** Sample dashboard rows for unit tests and the /dev/ui gallery. Times are fixed so relative times never drift. */
import type { ScenarioSummaryDto } from "@/lib/engine/schemas/dto";

/** The clock the samples are measured against. */
export const SAMPLE_NOW = Date.parse("2026-10-18T14:32:00Z");

export const dashboardSamples: readonly ScenarioSummaryDto[] = [
  {
    id: "sample-scn-paddle",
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
    lastRunGroup: { id: "sample-grp-219", label: "$219", status: "running", completedAt: null },
    exampleKey: null,
  },
  {
    id: "sample-scn-tagline",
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
      id: "sample-grp-tag",
      label: "Spin, unlocked",
      status: "completed",
      completedAt: "2026-10-17T16:05:00Z",
    },
    exampleKey: "ex2-tagline",
  },
  {
    id: "sample-scn-recall",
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
    id: "sample-scn-rival",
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
    lastRunGroup: { id: "sample-grp-rival", label: "$149 cut", status: "failed", completedAt: null },
    exampleKey: null,
  },
];
