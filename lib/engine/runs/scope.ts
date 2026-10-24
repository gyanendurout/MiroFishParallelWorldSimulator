// lib/engine/runs/scope.ts
import type { AgentRecord, RunGroupRecord, RunRecord, WorldRecord } from "@/lib/db/repositories";
import type { PopulationSpec } from "@/lib/engine/schemas";

import type { EngineContext } from "../context";
import { must } from "../guards";
import { roundWindows, type RoundWindow } from "../rounds/schedule";

/** Everything about one replica that does not change inside a round (re-read by every step, ARCHITECTURE §7.1). */
export type RunScope = {
  readonly run: RunRecord; readonly group: RunGroupRecord; readonly world: WorldRecord; readonly spec: PopulationSpec;
  readonly agents: readonly AgentRecord[]; readonly agentById: ReadonlyMap<string, AgentRecord>; readonly windows: readonly RoundWindow[];
};

export async function loadRunScope(ctx: EngineContext, runId: string): Promise<RunScope> {
  const run = must(await ctx.repos.runs.findById(runId), "Run");
  const [group, world, agents] = await Promise.all([ctx.repos.runGroups.findById(run.runGroupId), ctx.repos.worlds.findById(run.worldId), ctx.repos.agents.listByWorld(run.worldId)]);
  const w = must(world, "World");
  return {
    run, group: must(group, "Run group"), world: w, spec: must(w.spec, "World spec"), agents, agentById: new Map(agents.map((a) => [a.id, a])),
    windows: roundWindows(run.config.schedule),
  };
}

/** The ledger owner of a replica's calls. */
export const runRef = (run: Pick<RunRecord, "id" | "scenarioId" | "worldId">) => ({ scenarioId: run.scenarioId, refType: "run" as const, refId: run.id, worldId: run.worldId, runId: run.id });
