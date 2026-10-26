// lib/jobs/functions/start-run-group.ts
import { stepNames } from "@/lib/engine";

import type { JobDefinition } from "../driver";
import { dispatchQueuedRuns } from "../dispatch";
import type { JobEngine } from "./steps";

/** API §6.2 / §6.4: one `dispatch` step, for a new group and for every replica's follow-up (D55); FIFO across all groups. */
export const startRunGroup: JobDefinition<"run/start.requested", JobEngine> = {
  id: "start-run-group",
  trigger: "run/start.requested",
  retries: 3,
  concurrency: [{ limit: 1, key: "event.data.runGroupId" }],
  subject: (data) => ({ kind: "run_group", id: data.runGroupId }),
  async handler({ step, engine }) {
    await step.runStep(stepNames.dispatch, async () => ({
      dispatched: [...(await dispatchQueuedRuns(engine.driver(), { db: engine.db }))],
    }));
    return { status: "completed" };
  },
  // Nothing to fail: the replicas stay queued (queued → failed is no transition, DM §8) and the next dispatch claims them.
  onFailure: async () => undefined,
};
