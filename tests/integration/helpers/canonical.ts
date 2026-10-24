// tests/integration/helpers/canonical.ts — a finished (3-round, mock) group for interview tests
import type { RunGroupRecord } from "@/lib/db/repositories";
import type { EngineContext } from "@/lib/engine/context";

import { buildWorld, createRunGroup, scenarioWithKnowledge } from "./engine-factories";
import { runReplica } from "./run-replica";

const LAUNCH = [{ day: 1, time: "10:00", authorKind: "brand" as const, actorRole: "brand" as const, platform: "feed" as const, title: "Launch", content: "Meet {{subject}} at ${{price}}.", variables: { price: 249 } }];

/** A 12-agent world with a launch event and `replicas` fully simulated replicas. */
export async function finishedGroup(ctx: EngineContext, input: { readonly replicas: number }): Promise<{ group: RunGroupRecord; runIds: string[] }> {
  const scenario = await scenarioWithKnowledge(ctx);
  const world = await buildWorld(ctx, scenario.id, { size: 12, seed: 7 });
  const { group, runs } = await createRunGroup(ctx, { world, config: { replicas: input.replicas }, events: LAUNCH });
  for (const run of runs) await runReplica(ctx, run.id);
  return { group, runIds: runs.map((r) => r.id) };
}
