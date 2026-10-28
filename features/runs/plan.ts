import "server-only";

import { getEnv } from "@/lib/config/env";
import { API_LIMITS } from "@/lib/config/limits";
import { allowedModels } from "@/lib/config/models";
import {
  requireRow,
  type AgentRecord,
  type GroupEventInput,
  type Repositories,
  type ScenarioRecord,
  type WorldRecord,
} from "@/lib/db/repositories";
import {
  createEngineContext,
  defaultRunEvents,
  type RunEventDraft,
  estimateRunGroup,
  estimateRunGroupForSize,
  roundWindows,
  scheduleDays,
} from "@/lib/engine";
import type { CostEstimate, PopulationSpec, ReportTemplate, RunConfig } from "@/lib/engine/schemas";
import { RUN_PRESETS } from "@/lib/templates";
import { InvalidStateError, ValidationError, assertWithinLimit } from "@/lib/utils/errors";

import type { RunConfigInput, RunGroupDraft, SizeEstimateDraft } from "./schemas";
import { RunEventInput } from "./schemas";

const MINUTES_PER_DAY = 1_440;
const MINUTES_PER_HOUR = 60;
const DEFAULT_MAX_ACTIVE = 40;
const NARRATIVE_EVERY = 4;
const MIN_RELIABLE_REPLICAS = 3;
const AUTHOR_LABEL = {
  narrator: "Narrator",
  brand: "Brand",
  competitor: "Competitor",
  media: "Media",
  named_actor: "Named actor",
} as const;
/** DATA_MODEL section 4.12 default event sentiment by author kind. */
const DEFAULT_SENTIMENT = {
  narrator: 0,
  brand: 0.6,
  competitor: -0.2,
  media: 0,
  named_actor: 0,
} as const;

type Window = ReturnType<typeof roundWindows>[number];
type EventScope = {
  readonly windows: readonly Window[];
  readonly actors: readonly AgentRecord[];
  readonly communities: readonly string[];
  readonly lastDay: number;
};
export type PlannedEvent = GroupEventInput;
export type RunGroupPlan = {
  readonly scenario: ScenarioRecord;
  readonly world: WorldRecord;
  readonly config: RunConfig;
  readonly totalRounds: number;
  readonly events: readonly PlannedEvent[];
  readonly estimate: CostEstimate;
  readonly warnings: readonly string[];
  readonly input: RunGroupDraft;
};

function resolveModels(overrides: RunConfigInput["models"]): RunConfig["models"] {
  const env = getEnv();
  const models = {
    agent: env.AI_MODEL_AGENT,
    analyst: env.AI_MODEL_ANALYST,
    writer: env.AI_MODEL_WRITER,
    ...overrides,
  };
  const allowed = allowedModels(env);
  const issues = Object.entries(models)
    .filter(([, id]) => !allowed.includes(id))
    .map(([role, id]) => ({
      path: `config.models.${role}`,
      message: `${id} is not an allowed model.`,
      code: "not_allowed",
    }));
  if (issues.length > 0) throw new ValidationError("Choose an allowed model.", { issues });
  return models;
}

/** Presets fill replicas and schedule; an explicit value that differs makes the preset "custom" (ENGINE section 6.2). Caps are 422. */
export function resolveRunConfig(
  input: RunConfigInput,
  defaultPreset: keyof typeof RUN_PRESETS,
): RunConfig {
  const env = getEnv();
  const presetName = input.preset ?? defaultPreset;
  const preset = RUN_PRESETS[presetName];
  const replicas = input.replicas ?? preset.replicas;
  const schedule = input.schedule ?? preset.schedule;
  const maxCostUsd = input.maxCostUsd ?? env.MAX_REPLICA_COST_USD;
  const maxGroupCostUsd =
    input.maxGroupCostUsd ?? Math.min(replicas * maxCostUsd, env.MAX_RUN_GROUP_COST_USD);
  const maxActivePerRound = input.maxActivePerRound ?? DEFAULT_MAX_ACTIVE;
  assertWithinLimit("MAX_REPLICAS", replicas, env.MAX_REPLICAS, "replicas");
  assertWithinLimit(
    "MAX_ACTIVE_PER_ROUND",
    maxActivePerRound,
    API_LIMITS.MAX_ACTIVE_PER_ROUND,
    "active agents per round",
  );
  assertWithinLimit(
    "MAX_REPLICA_COST_USD",
    maxCostUsd,
    env.MAX_REPLICA_COST_USD,
    "USD per replica",
  );
  assertWithinLimit(
    "MAX_RUN_GROUP_COST_USD",
    maxGroupCostUsd,
    env.MAX_RUN_GROUP_COST_USD,
    "USD per run group",
  );
  const isCustom =
    replicas !== preset.replicas || JSON.stringify(schedule) !== JSON.stringify(preset.schedule);
  return {
    schedule,
    replicas,
    maxActivePerRound,
    models: resolveModels(input.models),
    preset: isCustom ? "custom" : presetName,
    maxCostUsd,
    maxGroupCostUsd,
    narrativeEvery: NARRATIVE_EVERY,
  };
}

/** Caps are 422 and checked before the engine's own 400 schedule validation (PD-6). */
function checkedWindows(schedule: RunConfig["schedule"]): readonly Window[] {
  const rounds = schedule.kind === "custom" ? schedule.hours.length : (schedule.rounds ?? 0);
  assertWithinLimit("MAX_ROUNDS", rounds, getEnv().MAX_ROUNDS, "rounds");
  if (schedule.kind === "custom") {
    assertWithinLimit(
      "MAX_ROUND_HOURS",
      Math.max(...schedule.hours),
      API_LIMITS.MAX_ROUND_HOURS,
      "simulated hours per round",
    );
  }
  return roundWindows(schedule);
}

function eventMinute(event: { readonly day: number; readonly time: string }): number {
  const [hours = 0, minutes = 0] = event.time.split(":").map(Number);
  return (event.day - 1) * MINUTES_PER_DAY + hours * MINUTES_PER_HOUR + minutes;
}

const windowOf = (scope: EventScope, minute: number): Window | undefined =>
  scope.windows.find((w) => minute >= w.startMinute && minute < w.endMinute);

/** API.md R14 validation beyond Zod: inside the schedule, forum events need a world community, authors are named actors. */
function resolveEvent(event: RunEventInput, ordinal: number, scope: EventScope): PlannedEvent {
  const simMinute = eventMinute(event);
  const window = windowOf(scope, simMinute);
  if (!window) {
    throw new ValidationError(`Day ${event.day} is outside Day 1–${scope.lastDay}.`, {
      reason: "event_outside_schedule",
      index: ordinal,
    });
  }
  const author = event.authorAgentId
    ? scope.actors.find((a) => a.id === event.authorAgentId)
    : event.authorKind === "brand"
      ? scope.actors.find((a) => a.actorRole === "brand")
      : undefined;
  if ((event.authorAgentId || event.authorKind === "named_actor") && !author) {
    throw new ValidationError("The event author must be a named actor of this world.", {
      reason: "unknown_author",
      index: ordinal,
    });
  }
  if (event.platform === "forum" && !scope.communities.includes(event.communitySlug ?? "")) {
    throw new ValidationError("Forum events need a community of this world.", {
      reason: "unknown_community",
      index: ordinal,
    });
  }
  return {
    ordinal,
    simMinute,
    round: window.round,
    authorKind: event.authorKind,
    authorAgentId: author?.id ?? null,
    authorLabel: event.authorLabel ?? author?.name ?? AUTHOR_LABEL[event.authorKind],
    platform: event.platform,
    communitySlug: event.platform === "forum" ? (event.communitySlug ?? null) : null,
    title: event.title,
    content: event.content,
    aboutSubject: event.aboutSubject,
    sentiment: event.sentiment ?? DEFAULT_SENTIMENT[event.authorKind],
    variables: event.variables,
    reachBoost: event.reachBoost,
    targetSegments: [...event.targetSegments],
  };
}

/** Event drafts that fit the schedule and world; named-actor drafts need their actor (PD-20). */
function fitDrafts(
  drafts: readonly RunEventDraft[],
  scope: EventScope,
): { readonly events: readonly RunEventInput[]; readonly dropped: number } {
  const events = drafts.map(({ authorRole, ...event }) =>
    RunEventInput.parse({
      ...event,
      authorAgentId: authorRole
        ? scope.actors.find((actor) => actor.actorRole === authorRole)?.id
        : undefined,
    }),
  );
  const usable = events.filter(
    (event) =>
      windowOf(scope, eventMinute(event)) !== undefined &&
      (event.authorKind !== "named_actor" || event.authorAgentId !== undefined),
  );
  return { events: usable, dropped: events.length - usable.length };
}

/** Template defaults (ENGINE section 3.3) that fit this schedule and world; the rest become a warning. */
function usableDefaults(
  input: RunGroupDraft,
  template: ScenarioRecord["template"],
  spec: PopulationSpec,
  scope: EventScope,
): { readonly events: readonly RunEventInput[]; readonly dropped: number } {
  return fitDrafts(defaultRunEvents({ template, spec, variables: input.variant.variables }), scope);
}

/** An example variant's events (`exampleRunGroups`) as request events: only those inside the schedule, authors resolved. */
export function exampleEventInputs(
  drafts: readonly RunEventDraft[],
  actors: readonly AgentRecord[],
  schedule: RunConfig["schedule"],
): readonly RunEventInput[] {
  const windows = roundWindows(schedule);
  return fitDrafts(drafts, { windows, actors, communities: [], lastDay: scheduleDays(windows) })
    .events;
}

async function resolveEvents(
  repos: Repositories,
  input: RunGroupDraft,
  world: WorldRecord,
  scenario: ScenarioRecord,
  windows: readonly Window[],
): Promise<{ readonly events: readonly PlannedEvent[]; readonly warnings: readonly string[] }> {
  assertWithinLimit("MAX_EVENTS", input.events?.length ?? 0, API_LIMITS.MAX_EVENTS, "events");
  const spec = world.spec;
  if (!spec) {
    throw new InvalidStateError(
      "The world has no population spec yet.",
      "world_not_ready",
      world.status,
    );
  }
  const [actors, communities] = await Promise.all([
    repos.agents.listActors(world.id),
    repos.communities.listByWorld(world.id),
  ]);
  const scope: EventScope = {
    windows,
    actors,
    communities: communities.map((c) => c.slug),
    lastDay: scheduleDays(windows),
  };
  const chosen = input.events
    ? { events: input.events, dropped: 0 }
    : usableDefaults(input, scenario.template, spec, scope);
  const events = chosen.events
    .map((event, index) => resolveEvent(event, index, scope))
    .toSorted((a, b) => a.simMinute - b.simMinute)
    .map((event, ordinal) => ({ ...event, ordinal }));
  return {
    events,
    warnings:
      chosen.dropped > 0
        ? [
            `${chosen.dropped} template event(s) do not fit this schedule or world and were left out.`,
          ]
        : [],
  };
}

/** Warnings shared by the world and no-world forms (R15 turns cap problems into warnings, R14 into 422). */
export function planWarnings(
  config: RunConfig,
  worldSize: number | null,
  estimate: CostEstimate,
): readonly string[] {
  const presetSize = config.preset === "custom" ? null : RUN_PRESETS[config.preset].size;
  const warnings: (string | null)[] = [
    config.replicas < MIN_RELIABLE_REPLICAS
      ? "Fewer than 3 replicas make the uncertainty bands unreliable."
      : null,
    presetSize !== null && worldSize !== null && presetSize !== worldSize
      ? `The ${config.preset} preset expects ${presetSize} agents; this world has ${worldSize}.`
      : null,
    estimate.usd.group > config.maxGroupCostUsd
      ? `The estimate ($${estimate.usd.group.toFixed(2)}) is above the group cap ($${config.maxGroupCostUsd.toFixed(2)}).`
      : null,
  ];
  return warnings.filter((warning): warning is string => warning !== null);
}

/** Shared by R14 and R15 (world form): resolved config, schedule, events, estimate (ENGINE section 16.3) and warnings. No writes. */
export async function planRunGroup(
  repos: Repositories,
  input: RunGroupDraft,
): Promise<RunGroupPlan> {
  const world = await requireRow(repos.worlds.findById(input.worldId), "World");
  if (world.status !== "ready") {
    throw new InvalidStateError("The world is not ready yet.", "world_not_ready", world.status);
  }
  const scenario = await requireRow(repos.scenarios.findById(world.scenarioId), "Scenario");
  const source = input.clonedFromId ? await repos.runGroups.findById(input.clonedFromId) : null;
  if (input.clonedFromId && source?.scenarioId !== scenario.id) {
    throw new ValidationError("The variant source is not part of this scenario.", {
      reason: "unknown_clone_source",
    });
  }
  const config = resolveRunConfig(input.config, scenario.settings.defaultPreset);
  const windows = checkedWindows(config.schedule);
  const resolved = await resolveEvents(repos, input, world, scenario, windows);
  const estimate = await estimateRunGroup(await createEngineContext(), {
    worldId: world.id,
    config,
  });
  return {
    scenario,
    world,
    config,
    totalRounds: windows.length,
    events: resolved.events,
    estimate,
    input,
    warnings: [...resolved.warnings, ...planWarnings(config, world.targetSize, estimate)],
  };
}

/** R15 without a world (addendum G8): pure math from the size, the replicas and the schedule. */
export function planSizeEstimate(input: SizeEstimateDraft): {
  readonly estimate: CostEstimate;
  readonly warnings: readonly string[];
} {
  const env = getEnv();
  const config = resolveRunConfig(
    {
      replicas: input.replicas,
      schedule: input.schedule,
      maxActivePerRound: input.maxActivePerRound,
    },
    "standard",
  );
  checkedWindows(config.schedule);
  assertWithinLimit("MAX_AGENTS", input.agents, env.MAX_AGENTS, "agents");
  const reportTemplate: ReportTemplate = input.reportTemplate ?? "launch_pricing_memo";
  const estimate = estimateRunGroupForSize({
    agents: input.agents,
    config,
    reportTemplate,
    maxConcurrentRuns: env.MAX_CONCURRENT_RUNS,
    at: new Date(),
    ...(env.AI_MODEL_PRICES_JSON ? { priceOverrides: env.AI_MODEL_PRICES_JSON } : {}),
  });
  return { estimate, warnings: planWarnings(config, input.agents, estimate) };
}
