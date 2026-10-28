// tests/integration/helpers/fixtures.ts — fixtures built through the real routes (mock provider)
import { POST as extract } from "@/app/api/scenarios/[id]/extract/route";
import { POST as addSeeds } from "@/app/api/scenarios/[id]/seeds/route";
import { POST as createRunGroupRoute } from "@/app/api/run-groups/route";
import { POST as createWorldRoute } from "@/app/api/scenarios/[id]/worlds/route";
import { POST as createScenarioRoute } from "@/app/api/scenarios/route";
import { getDb } from "@/lib/db/client";
import { buildEngineContext } from "@/lib/engine/context";
import {
  knowledgeChunkStep,
  knowledgeExtractBatchStep,
  knowledgeFinalizeStep,
  knowledgeMergeStep,
} from "@/lib/engine/knowledge/extract";
import { fixedClock } from "@/lib/utils/clock";

import { drainJobs, holdJobs } from "./api-db";
import { call, dataOf } from "./route";

export const QUESTION =
  "How will the pickleball community react to the Kestrel Apex foam paddle at $219?";
export const SEED_TEXT = [
  "Kestrel Apex is a new foam-core pickleball paddle from Kestrel Sports, priced at $219 and launching on 3 March 2026.",
  "Kestrel Sports says the Kestrel Apex keeps its pop for 18 months. Courtside News praised its spin in an early review.",
  "On the Gear Talk forum, value seekers say $219 is high when the Vantage Pro sells for $149.",
  "Courtside News also reported that the Vantage Pro maker plans a price cut. USA Pickleball approved the Kestrel Apex on 1 March 2026.",
].join(" ");

export async function createScenario(json: Record<string, unknown> = {}): Promise<string> {
  const res = await call(createScenarioRoute, "/api/scenarios", {
    json: { question: QUESTION, template: "launch_pricing", ...json },
  });
  return dataOf<{ scenario: { id: string } }>(res, 201).scenario.id;
}

/**
 * The extract-knowledge job's steps run directly on the route database: the job registry is empty
 * until T2.11, so the inline driver has no definition to run for `scenario/extract.requested`.
 */
export async function runExtraction(scenarioId: string): Promise<void> {
  const ctx = buildEngineContext({
    db: await getDb(),
    clock: fixedClock("2026-10-18T12:00:00.000Z"),
  });
  const chunk = await knowledgeChunkStep(ctx, { scenarioId });
  for (let batch = 1; batch <= chunk.summary.batches; batch += 1) {
    await knowledgeExtractBatchStep(ctx, { scenarioId, batch });
  }
  const merge = await knowledgeMergeStep(ctx, {
    scenarioId,
    expectedChunks: chunk.summary.chunks,
  });
  await knowledgeFinalizeStep(ctx, { scenarioId, merge: merge.summary });
}

/** Scenario with one text seed, extracted to `ready` (R8 through the route, then the job's steps). */
export async function readyScenario(): Promise<string> {
  const id = await createScenario();
  dataOf(
    await call(addSeeds, "", { params: { id }, json: { text: SEED_TEXT, title: "Launch facts" } }),
    201,
  );
  const held = holdJobs();
  dataOf(await call(extract, "", { params: { id }, method: "POST" }), 202);
  held.mockRestore();
  await runExtraction(id);
  return id;
}

/** Ready world plus a 1-replica, 2-round group run to completion (auto-report on, so one report exists). */
export async function finishedRunGroup(): Promise<{
  readonly scenarioId: string;
  readonly worldId: string;
  readonly runGroupId: string;
  readonly runId: string;
}> {
  const { scenarioId, worldId } = await readyWorld();
  const created = dataOf<{ runGroup: { id: string }; runs: { id: string }[] }>(
    await call(createRunGroupRoute, "/api/run-groups", { json: { worldId, ...TINY_RUN } }),
    201,
  );
  await drainJobs();
  return { scenarioId, worldId, runGroupId: created.runGroup.id, runId: created.runs[0]?.id ?? "" };
}

export const TINY_RUN = {
  variant: { label: "$219", variables: { price: 219 } },
  config: { schedule: { kind: "custom", hours: [12, 12] }, replicas: 1, maxActivePerRound: 5 },
  events: [],
} as const;

/** Ready scenario plus a world of 20 agents (seed 7) built by the mock provider through the build job. */
export async function readyWorld(
  json: Record<string, unknown> = {},
): Promise<{ readonly scenarioId: string; readonly worldId: string }> {
  const scenarioId = await readyScenario();
  const res = await call(createWorldRoute, "", {
    params: { id: scenarioId },
    json: { size: 20, seed: 7, ...json },
  });
  const worldId = dataOf<{ world: { id: string } }>(res, 201).world.id;
  await drainJobs();
  return { scenarioId, worldId };
}
