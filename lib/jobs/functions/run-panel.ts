// lib/jobs/functions/run-panel.ts
import {
  failPanel,
  panelAggregateStep,
  panelBatches,
  panelBatchStep,
  stepNames,
} from "@/lib/engine";

import type { JobDefinition } from "../driver";
import { engineStep, numbered, type JobEngine } from "./steps";

/**
 * API §6.2: batch-NN (≤ 20 agents each; answers then mapping) SEQUENTIALLY — each batch reads and rewrites the panel's
 * `answers` — then aggregate. The batch count reads the panel's fixed agent list, so every Inngest re-entry sees the same steps.
 */
export const runPanel: JobDefinition<"interview/panel.requested", JobEngine> = {
  id: "run-panel",
  trigger: "interview/panel.requested",
  retries: 3,
  concurrency: [{ limit: 2 }, { limit: 1, key: "event.data.interviewId" }],
  subject: (data) => ({ kind: "interview", id: data.interviewId }),
  async handler({ event, step, progress, engine }) {
    const job = { step, progress, engine };
    const { interviewId } = event.data;
    for (const batch of numbered(await panelBatches(engine.ctx, interviewId))) {
      await engineStep(job, stepNames.panelBatch(batch), (ctx) =>
        panelBatchStep(ctx, { interviewId, batch }),
      );
    }
    await engineStep(job, stepNames.aggregate, (ctx) => panelAggregateStep(ctx, { interviewId }));
    return { status: "completed" };
  },
  onFailure: ({ event, error, engine }) =>
    failPanel(engine.ctx, { interviewId: event.data.interviewId, error }),
};
