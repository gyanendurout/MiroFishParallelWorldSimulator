// lib/jobs/functions/extract-knowledge.ts
import {
  failExtraction,
  knowledgeChunkStep,
  knowledgeExtractBatchStep,
  knowledgeFinalizeStep,
  knowledgeMergeStep,
  stepNames,
} from "@/lib/engine";

import type { JobDefinition } from "../driver";
import { engineStep, engineSteps, numbered, type JobEngine } from "./steps";

/** API §6.2: chunk → extract-batch-NN (parallel) → merge-entities → finalize. */
export const extractKnowledge: JobDefinition<"scenario/extract.requested", JobEngine> = {
  id: "extract-knowledge",
  trigger: "scenario/extract.requested",
  retries: 3,
  concurrency: [{ limit: 1, key: "event.data.scenarioId" }],
  subject: (data) => ({ kind: "scenario", id: data.scenarioId }),
  async handler({ event, step, progress, engine }) {
    const job = { step, progress, engine };
    const { scenarioId } = event.data;
    const chunk = await engineStep(job, stepNames.chunk, (ctx) =>
      knowledgeChunkStep(ctx, { scenarioId }),
    );
    await engineSteps(
      job,
      numbered(chunk.batches).map((batch) => ({
        name: stepNames.extractBatch(batch),
        fn: (ctx) => knowledgeExtractBatchStep(ctx, { scenarioId, batch }),
      })),
    );
    const merge = await engineStep(job, stepNames.mergeEntities, (ctx) =>
      knowledgeMergeStep(ctx, { scenarioId, expectedChunks: chunk.chunks }),
    );
    await engineStep(job, stepNames.finalize, (ctx) =>
      knowledgeFinalizeStep(ctx, { scenarioId, merge }),
    );
    return { status: "completed" };
  },
  onFailure: ({ event, error, engine }) =>
    failExtraction(engine.ctx, { scenarioId: event.data.scenarioId, error }),
};
