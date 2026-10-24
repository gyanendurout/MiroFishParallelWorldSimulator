import type { RunGroupRecord, ScenarioRecord } from "@/lib/db/repositories";
import type { EngineContext } from "@/lib/engine/context";
import { canonicalRunExport } from "@/lib/engine/runs/digest";

import { completeReplica, runReplica } from "./run-replica";
import {
  buildWorld,
  createRunGroup,
  scenarioWithKnowledge,
  type FactoryEvent,
} from "./engine-factories";

export const LAUNCH_EVENT: FactoryEvent = {
  day: 1,
  time: "10:00",
  authorKind: "brand",
  actorRole: "brand",
  platform: "feed",
  title: "Launch",
  content: "Meet {{subject}} at ${{price}}.",
  variables: { price: 249 },
};

export type ReplicaSetupOptions = {
  readonly replicas?: number;
  readonly maxCostUsd?: number;
  readonly size?: number;
  readonly maxActivePerRound?: number;
  readonly autoReport?: boolean;
  readonly maxGroupCostUsd?: number;
};

/** Scenario → world (12 agents unless `size`; seed 7) → one-replica group (uniform-12h × 3) with the launch event. */
export async function replicaSetup(
  ctx: EngineContext,
  options: ReplicaSetupOptions = {},
): Promise<{ runId: string; groupId: string; runIds: string[] }> {
  const scenario = await scenarioWithKnowledge(ctx);
  const world = await buildWorld(ctx, scenario.id, { size: options.size ?? 12, seed: 7 });
  const config = {
    replicas: options.replicas ?? 1,
    ...(options.maxCostUsd ? { maxCostUsd: options.maxCostUsd } : {}),
    ...(options.maxGroupCostUsd ? { maxGroupCostUsd: options.maxGroupCostUsd } : {}),
    ...(options.maxActivePerRound ? { maxActivePerRound: options.maxActivePerRound } : {}),
  };
  const { group, runs } = await createRunGroup(ctx, {
    world,
    config,
    events: [LAUNCH_EVENT],
    ...(options.autoReport === undefined ? {} : { autoReport: options.autoReport }),
  });
  return { runId: runs[0]?.id ?? "", groupId: group.id, runIds: runs.map((r) => r.id) };
}

export const canonicalRun = canonicalRunExport;

/** A 12-agent world with the launch event, `replicas` replicas each run through runReplica (no finalize); same shape as replicaSetup. */
export async function finishedGroup(
  ctx: EngineContext,
  input: { readonly replicas?: number } = {},
): Promise<{ runId: string; groupId: string; runIds: string[] }> {
  const setup = await replicaSetup(ctx, { replicas: input.replicas ?? 1 });
  for (const id of setup.runIds) await runReplica(ctx, id);
  return setup;
}

const INTERVIEW_LAUNCH = [
  {
    day: 1,
    time: "10:00",
    authorKind: "brand" as const,
    actorRole: "brand" as const,
    platform: "feed" as const,
    title: "Launch",
    content: "Meet {{subject}} at ${{price}}.",
    variables: { price: 249 },
  },
];

/** A 12-agent world with a launch event and `replicas` fully simulated replicas, returning the group record (interview tests). */
export async function finishedGroupRecord(
  ctx: EngineContext,
  input: { readonly replicas: number },
): Promise<{ group: RunGroupRecord; runIds: string[] }> {
  const scenario = await scenarioWithKnowledge(ctx);
  const world = await buildWorld(ctx, scenario.id, { size: 12, seed: 7 });
  const { group, runs } = await createRunGroup(ctx, {
    world,
    config: { replicas: input.replicas },
    events: INTERVIEW_LAUNCH,
  });
  for (const run of runs) await runReplica(ctx, run.id);
  return { group, runIds: runs.map((r) => r.id) };
}

/** A group whose replicas all ran and finalized (usable for reports), with its record and scenario (report tests). */
export async function reportGroup(
  ctx: EngineContext,
  input: { readonly replicas?: number } = {},
): Promise<{ group: RunGroupRecord; scenario: ScenarioRecord; runIds: string[] }> {
  const setup = await replicaSetup(ctx, { replicas: input.replicas ?? 2 });
  for (const id of setup.runIds) await completeReplica(ctx, id);
  const group = await ctx.repos.runGroups.findById(setup.groupId);
  const scenario = group ? await ctx.repos.scenarios.findById(group.scenarioId) : null;
  if (!group || !scenario) throw new Error("report group setup failed");
  return { group, scenario, runIds: setup.runIds };
}
