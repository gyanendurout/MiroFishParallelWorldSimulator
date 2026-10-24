/**
 * TEMPORARY fixtures (USE_FIXTURES=1; removed in T4.7.5). Ids start with `fx-` (PD-16). The hub the T4.3 pages show
 * for `fx-scn-launch`: 3 seeds, world v2 (+ v1), run groups A $199 completed, B $219 running, C $239 completed
 * unpaired, one memo report, one chat and one panel.
 */
import type { ScenarioHubDto } from "./queries";

const NOW = "2026-10-18T14:30:00Z";
const SEED_BASE = {
  filename: null,
  sourceUrl: null,
  finalUrl: null,
  fetchedAt: null,
  byteSize: null,
  parseWarnings: [],
  extractedAt: NOW,
  createdAt: "2026-10-14T09:00:00Z",
} as const;

export const HUB_FIXTURE_ID = "fx-scn-launch";

export function hubFixture(id: string): ScenarioHubDto | null {
  if (id !== HUB_FIXTURE_ID) return null;
  return {
    scenario: {
      id,
      title: "Kestrel Apex Foam at $219",
      question: "How will the pickleball community react to our new foam paddle at $219?",
      description: null,
      template: "launch_pricing",
      status: "ready",
      subjectHint: "Kestrel Apex Foam",
      seed: 1000,
      settings: { populationSize: 80, segmentSource: "seeds", defaultPreset: "standard", defaultReportTemplate: "launch_pricing_memo" },
      knowledgeStale: false,
      knowledgeStats: {
        documents: 3, chunks: 14, entities: 214, relations: 380, facts: 96, truncatedEntities: 0,
        mergedByRule: 12, mergedByModel: 3, extractedAt: NOW, costUsd: 0.08,
      },
      progress: null,
      exampleKey: null,
      error: null,
      counts: { seeds: 3, worlds: 2, runGroups: 3, reports: 1, interviews: 2 },
      costUsd: 1.96,
      createdAt: "2026-10-14T09:00:00Z",
      updatedAt: NOW,
    },
    seeds: [
      { id: "fx-seed-1", kind: "text", title: "Launch facts", charCount: 2400, wordCount: 410, preview: "Kestrel Apex Foam launches at $219…", ...SEED_BASE },
      { id: "fx-seed-2", kind: "url", title: "Forum thread: foam cores", charCount: 5200, wordCount: 880, preview: "Players compare foam cores…", ...SEED_BASE },
      { id: "fx-seed-3", kind: "file", title: "Competitor price sheet", charCount: 1800, wordCount: 300, preview: "Flagship paddles run $129–$249…", ...SEED_BASE },
    ],
    worlds: [
      { id: "fx-wld-2", name: "World A v2 · seed 1000", version: 2, status: "ready", seed: 1000, targetSize: 80, specSource: "edited", parentWorldId: "fx-wld-1", progress: null, costUsd: 0.21, error: null, builtAt: NOW, createdAt: NOW },
      { id: "fx-wld-1", name: "World A v1 · seed 1000", version: 1, status: "ready", seed: 1000, targetSize: 80, specSource: "generated", parentWorldId: null, progress: null, costUsd: 0.2, error: null, builtAt: "2026-10-14T10:00:00Z", createdAt: "2026-10-14T10:00:00Z" },
    ],
    runGroups: [
      { id: "fx-grp-239", worldId: "fx-wld-2", label: "$239", status: "completed", partialReason: null, replicas: 3, baseSeed: 2000, costUsd: 0.7, createdAt: "2026-10-18T10:00:00Z", startedAt: "2026-10-18T10:01:00Z", completedAt: "2026-10-18T10:12:00Z" },
      { id: "fx-grp-219", worldId: "fx-wld-2", label: "$219", status: "running", partialReason: null, replicas: 3, baseSeed: 1000, costUsd: 0.56, createdAt: "2026-10-18T14:00:00Z", startedAt: "2026-10-18T14:01:00Z", completedAt: null },
      { id: "fx-grp-199", worldId: "fx-wld-1", label: "$199", status: "completed", partialReason: null, replicas: 3, baseSeed: 1000, costUsd: 0.7, createdAt: "2026-10-15T10:00:00Z", startedAt: "2026-10-15T10:01:00Z", completedAt: "2026-10-15T10:11:00Z" },
    ],
    reports: [
      { id: "fx-rpt-1", template: "launch_pricing_memo", status: "ready", title: "Launch & pricing memo: $199 vs $239", runGroupIds: ["fx-grp-199", "fx-grp-239"], createdAt: "2026-10-18T10:20:00Z" },
    ],
    interviews: [
      { id: "fx-int-1", kind: "chat", status: "completed", title: "Chat with Dana Ruiz", runGroupId: "fx-grp-199", runId: "fx-run-1", agentId: "fx-agt-0", createdAt: "2026-10-16T09:00:00Z" },
      { id: "fx-int-2", kind: "panel", status: "completed", title: "Price panel · 80 agents", runGroupId: "fx-grp-199", runId: "fx-run-1", agentId: null, createdAt: "2026-10-16T10:00:00Z" },
    ],
  } as unknown as ScenarioHubDto;
}
