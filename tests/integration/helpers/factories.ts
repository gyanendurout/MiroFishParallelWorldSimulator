import type { Database } from "@/lib/db/client";
import {
  createRepositories,
  type NewAgentRecord,
  type NewScenarioRecord,
} from "@/lib/db/repositories";
import type { CostEstimate } from "@/lib/engine/schemas/cost";
import type { RunConfig } from "@/lib/engine/schemas/run";

/**
 * Test factories (TESTING.md section 5): plain objects with spread overrides, inserted through the
 * repositories so every test exercises the same boundary validation as production code.
 */
export const BASE_SEED = 1000;
export const NOW = new Date("2026-10-18T09:00:00.000Z");

export const RUN_CONFIG: RunConfig = {
  schedule: { kind: "preset", preset: "uniform-12h", rounds: 3 },
  replicas: 2,
  maxActivePerRound: 12,
  models: { agent: "claude-haiku-5-5", analyst: "claude-sonnet-5-5", writer: "claude-sonnet-5-5" },
  preset: "custom",
  maxCostUsd: 2,
  maxGroupCostUsd: 10,
  narrativeEvery: 4,
};

export const ESTIMATE: CostEstimate = {
  agentCalls: 30,
  analystCalls: 1,
  writerCalls: 0,
  inputTokens: 50_000,
  cachedInputTokens: 25_000,
  outputTokens: 8_000,
  usd: { perReplica: 0, group: 0, report: 0 },
  wallClockMinutes: 1,
  priceTableVersion: "anthropic-2026-10-18",
  computedAt: NOW.toISOString(),
};

export async function makeScenario(db: Database, overrides: Partial<NewScenarioRecord> = {}) {
  return createRepositories(db).scenarios.insert({
    title: "Kestrel Apex launch",
    question: "Is a $249 price supportable for the Kestrel Apex launch?",
    template: "launch_pricing",
    seed: BASE_SEED,
    ...overrides,
  });
}

export async function makeWorld(db: Database, scenarioId: string) {
  return createRepositories(db).worlds.insert({
    scenarioId,
    name: "World A v1 - seed 7",
    seed: 7,
    targetSize: 12,
    specSource: "library",
  });
}

/** AgentAttributesSchema caps age at 90, so large fixtures stay valid. */
const MAX_AGENT_AGE = 90;

const agentAttributes = (index: number): NewAgentRecord["attributes"] => ({
  segmentId: index % 2 === 0 ? "REG" : "VALUE",
  isSkeptic: index % 2 === 1,
  age: Math.min(30 + index, MAX_AGENT_AGE),
  region: "US-South",
  incomeBand: "middle",
  experience: "intermediate",
  platforms: { feed: 0.7, forum: 0.4 },
  ocean: { o: 0.5, c: 0.5, e: 0.5, a: 0.5, n: 0.5 },
  stubbornness: 0.4,
  priceSensitivity: 3,
  brandAffinity: { subject: 0.1 },
  communities: ["gear-talk"],
  interestTags: ["gear", "value"],
  outDegreeTarget: 4,
});

const agentPersona = (index: number): NewAgentRecord["persona"] => ({
  bio: `Agent ${index} plays twice a week and compares paddles before buying.`,
  voice: { tone: "plain", verbosity: "medium", emoji: "none", slang: [] },
  interests: ["drills", "gear", "value"],
  changeMyMind: "Independent lab tests.",
  stanceText: "Curious but careful.",
});

export function agentRow(
  worldId: string,
  index: number,
  overrides: Partial<NewAgentRecord> = {},
): NewAgentRecord {
  return {
    worldId,
    index,
    segmentId: index % 2 === 0 ? "REG" : "VALUE",
    actorRole: null,
    name: `Agent ${index}`,
    handle: `@agent_${index}`,
    activityTier: "regular",
    influenceTier: "nano",
    attributes: agentAttributes(index),
    persona: agentPersona(index),
    baseline: {
      awareness: 0.2,
      sentiment: 0.1,
      intent: 0.15,
      confidence: 0.5,
      stanceText: "Curious but careful.",
    },
    systemPrompt: "x".repeat(2_100),
    systemPromptHash: "0".repeat(64),
    promptTokens: 525,
    seed: index,
    model: "mock",
    promptVersion: "persona@1",
    ...overrides,
  };
}

export async function makeAgents(db: Database, worldId: string, count: number) {
  return createRepositories(db).agents.upsertMany(
    Array.from({ length: count }, (_, i) => agentRow(worldId, i)),
  );
}

export async function makeRunGroup(
  db: Database,
  scenarioId: string,
  worldId: string,
  replicas = 2,
) {
  return createRepositories(db).runGroups.createWithReplicas({
    group: {
      scenarioId,
      worldId,
      label: "$249",
      variant: { label: "$249", description: "", variables: { price: 249 } },
      config: { ...RUN_CONFIG, replicas },
      baseSeed: BASE_SEED,
      replicas,
      estimate: ESTIMATE,
    },
    events: [],
    totalRounds: 3,
    now: NOW,
  });
}

/** scenario -> world -> agents -> run group, the common starting point of repository tests. */
export async function makeRunFixture(
  db: Database,
  options: { agents?: number; replicas?: number } = {},
) {
  const scenario = await makeScenario(db);
  const world = await makeWorld(db, scenario.id);
  const agents = await makeAgents(db, world.id, options.agents ?? 4);
  const { group, runs } = await makeRunGroup(db, scenario.id, world.id, options.replicas ?? 2);
  return { scenario, world, agents, group, runs };
}
