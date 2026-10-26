// lib/jobs/functions/build-world.ts
import {
  agentsBatchStep,
  failWorld,
  finalizeWorldStep,
  populationSpecStep,
  seedPostsStep,
  socialGraphStep,
  stepNames,
} from "@/lib/engine";

import type { JobDefinition } from "../driver";
import { engineStep, engineSteps, numbered, type JobEngine } from "./steps";

/** API §6.2: population-spec → agents-batch-NN (parallel) → social-graph → seed-posts → finalize. */
export const buildWorld: JobDefinition<"world/build.requested", JobEngine> = {
  id: "build-world",
  trigger: "world/build.requested",
  retries: 3,
  concurrency: [{ limit: 1, key: "event.data.worldId" }],
  subject: (data) => ({ kind: "world", id: data.worldId }),
  async handler({ event, step, progress, engine }) {
    const job = { step, progress, engine };
    const { worldId, reuseSpec } = event.data;
    const spec = await engineStep(job, stepNames.populationSpec, (ctx) =>
      populationSpecStep(ctx, { worldId, reuseSpec }),
    );
    await engineSteps(
      job,
      numbered(spec.agentBatches).map((batch) => ({
        name: stepNames.agentsBatch(batch),
        fn: (ctx) => agentsBatchStep(ctx, { worldId, batch }),
      })),
    );
    const graph = await engineStep(job, stepNames.socialGraph, (ctx) =>
      socialGraphStep(ctx, { worldId }),
    );
    await engineStep(job, stepNames.seedPosts, (ctx) => seedPostsStep(ctx, { worldId }));
    await engineStep(job, stepNames.finalize, (ctx) =>
      finalizeWorldStep(ctx, { worldId, graph: graph.graph }),
    );
    return { status: "completed" };
  },
  onFailure: ({ event, error, engine }) =>
    failWorld(engine.ctx, { worldId: event.data.worldId, error }),
};
