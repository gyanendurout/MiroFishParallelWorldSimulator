// lib/engine/runs/estimate.ts
import { priceFor, PRICE_TABLE_VERSION, type TokenPrice } from "@/lib/ai/cost";
import type { ModelPrice } from "@/lib/config/env";
import type { AgentRecord } from "@/lib/db/repositories";
import type { CostEstimate, ReportTemplate, RunConfig } from "@/lib/engine/schemas";
import { ACTOR_OVERLAY, actorOverlayCount, REPORT_TEMPLATES } from "@/lib/templates";

import { HEAVY_ACTORS } from "../agents/sample";
import { ACTIVATION, ACTIVITY_TIERS, MEMORY, SAMPLING, type ActivityTierName } from "../constants";
import type { EngineContext } from "../context";
import { must } from "../guards";
import { sum } from "../math";
import { activationProbability } from "../rounds/activation";
import { scheduleHours } from "../rounds/schedule";
import { narrativeRounds, narrativesUsd, prefixWriteUsd, summaryUsd, turnUsd } from "./gates";

export type TierCounts = Readonly<Record<ActivityTierName, number>>;
/** D25: +10% for mentions and idle forcing. */
const BOOST = 1.1;
const SECONDS = { perBatch: 12, perRound: 4, perNarrative: 30 } as const;
const TOKENS = { turnIn: 900, turnCached: 850, turnOut: 250, summaryIn: 600, summaryOut: 150, narrativeIn: 9_000, narrativeOut: 1_500 } as const;
const sectionUsd = (p: TokenPrice): number => (8_000 * p.input + 1_500 * p.output) / 1e6;
const summaryCallUsd = (p: TokenPrice): number => (20_000 * p.input + 3_000 * p.output) / 1e6;
const round6 = (v: number): number => Number(v.toFixed(6));

/** Tier counts of a built world (actors included). */
export function tierCountsOf(agents: readonly Pick<AgentRecord, "activityTier">[]): TierCounts {
  return { lurker: 0, occasional: 0, regular: 0, heavy: 0, ...Object.fromEntries(ACTIVITY_TIERS.map((t) => [t, agents.filter((a) => a.activityTier === t).length])) };
}

/** Before a world exists (addendum G8): activity shares × N plus the overlay's first A actors with their fixed tiers. */
export function expectedTierCounts(n: number): TierCounts {
  const actors = ACTOR_OVERLAY.slice(0, actorOverlayCount(n));
  const heavy = actors.filter((a) => HEAVY_ACTORS.has(a.role)).length;
  const share = (t: ActivityTierName): number => (SAMPLING.activityShares[ACTIVITY_TIERS.indexOf(t)] ?? 0) * n;
  return { lurker: share("lurker"), occasional: share("occasional"), regular: share("regular") + actors.length - heavy, heavy: share("heavy") + heavy };
}

export function turnsPerRound(tiers: TierCounts, hours: readonly number[], cap: number): number[] {
  return hours.map((h) => Math.min(cap, BOOST * sum(ACTIVITY_TIERS.map((t) => tiers[t] * activationProbability(t, h, false)))));
}

/** ENGINE §16.3, pure; priced from config.models with the price table even in mock mode. Counts and tokens are for the whole group. */
export function estimateFromTiers(input: { readonly tiers: TierCounts; readonly agentsInWorld: number; readonly config: RunConfig; readonly sections: number; readonly maxConcurrentRuns: number; readonly at: Date; readonly priceOverrides?: Readonly<Record<string, ModelPrice>> }): CostEstimate {
  const { config } = input;
  const price = (model: string): TokenPrice => priceFor(model, input.priceOverrides).price;
  const hours = scheduleHours(config.schedule);
  const perRound = turnsPerRound(input.tiers, hours, config.maxActivePerRound);
  const turns = sum(perRound);
  const summaries = turns / MEMORY.refreshEvery;
  const narratives = narrativeRounds(hours.length, config.narrativeEvery).length;
  const agent = price(config.models.agent);
  const perReplica = turns * turnUsd(agent) + summaries * summaryUsd(agent) + input.agentsInWorld * prefixWriteUsd(agent) + narratives * narrativesUsd(price(config.models.analyst));
  const writer = price(config.models.writer);
  const seconds = sum(perRound.map((t) => Math.ceil(t / ACTIVATION.batchSize) * SECONDS.perBatch + SECONDS.perRound)) + narratives * SECONDS.perNarrative;
  const r = config.replicas;
  return {
    agentCalls: Math.round(r * (turns + summaries)), analystCalls: r * narratives, writerCalls: input.sections + 1,
    inputTokens: Math.round(r * (turns * TOKENS.turnIn + summaries * TOKENS.summaryIn + narratives * TOKENS.narrativeIn)), cachedInputTokens: Math.round(r * turns * TOKENS.turnCached),
    outputTokens: Math.round(r * (turns * TOKENS.turnOut + summaries * TOKENS.summaryOut + narratives * TOKENS.narrativeOut)),
    usd: { perReplica: round6(perReplica), group: round6(r * perReplica), report: round6(input.sections * sectionUsd(writer) + summaryCallUsd(writer)) },
    wallClockMinutes: Math.round((10 * seconds * Math.ceil(r / input.maxConcurrentRuns)) / 60) / 10, priceTableVersion: PRICE_TABLE_VERSION, computedAt: input.at.toISOString(),
  };
}

/** Addendum G8: R15 without a world (pure math from the size and the report template). */
export function estimateRunGroupForSize(input: { readonly agents: number; readonly config: RunConfig; readonly reportTemplate: ReportTemplate; readonly maxConcurrentRuns: number; readonly at: Date; readonly priceOverrides?: Readonly<Record<string, ModelPrice>> }): CostEstimate {
  return estimateFromTiers({ tiers: expectedTierCounts(input.agents), agentsInWorld: input.agents + actorOverlayCount(input.agents), config: input.config, sections: REPORT_TEMPLATES[input.reportTemplate].sections.length, maxConcurrentRuns: input.maxConcurrentRuns, at: input.at, ...(input.priceOverrides ? { priceOverrides: input.priceOverrides } : {}) });
}

/** Facade (API R15, R14 creation check): the world's tiers when built, else the expected ones. */
export async function estimateRunGroup(ctx: EngineContext, input: { readonly worldId: string; readonly config: RunConfig }): Promise<CostEstimate> {
  const world = must(await ctx.repos.worlds.findById(input.worldId), "World");
  const [agents, scenario] = await Promise.all([ctx.repos.agents.listByWorld(world.id), ctx.repos.scenarios.findById(world.scenarioId)]);
  const template = must(scenario, "Scenario").settings.defaultReportTemplate;
  const common = { config: input.config, maxConcurrentRuns: ctx.limits.maxConcurrentRuns, at: ctx.clock.now(), ...(ctx.env.AI_MODEL_PRICES_JSON ? { priceOverrides: ctx.env.AI_MODEL_PRICES_JSON } : {}) };
  if (agents.length === 0) return estimateRunGroupForSize({ ...common, agents: world.targetSize, reportTemplate: template });
  return estimateFromTiers({ ...common, tiers: tierCountsOf(agents), agentsInWorld: agents.length, sections: REPORT_TEMPLATES[template].sections.length });
}
