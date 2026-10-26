// lib/jobs/functions/run-simulation.ts
import { getEnv } from "@/lib/config/env";
import {
  failRun,
  finalizeRunStep,
  initRunStep,
  roundBatchStep,
  roundEventsStep,
  roundNarrativesStep,
  roundSettleStep,
  stepNames,
  type StopReason,
} from "@/lib/engine";

import type { JobDefinition, JobEvent, JobOutcome } from "../driver";
import { eventIds, jobEvent } from "../events";
import { engineStep, type JobEngine, type JobScope } from "./steps";

/** One replica's job: its run and the dispatch it serves (the fence every gate compares, G7 ruling). */
type Replica = JobScope & { readonly runId: string; readonly dispatchCount: number };

/** round-RR-batch-BB in order; the first stop ends the round's batches. */
async function runBatches(
  job: Replica,
  round: number,
  batches: number,
): Promise<StopReason | null> {
  const { runId, dispatchCount } = job;
  let stop: StopReason | null = null;
  for (let batch = 1; batch <= batches && stop === null; batch++) {
    const out = await engineStep(job, stepNames.roundBatch(round, batch), (ctx) =>
      roundBatchStep(ctx, { runId, round, batch, dispatchCount }),
    );
    stop = out.stop;
  }
  return stop;
}

/**
 * ARCHITECTURE §7.4 for one round: events → batches → settle (a cost-cap stop still settles, `batchStop`) → narratives when
 * due and never after a stop. A cancel or step-budget stop ends the round at once.
 */
async function runRound(job: Replica, round: number): Promise<StopReason | null> {
  const fence = { runId: job.runId, round, dispatchCount: job.dispatchCount };
  const events = await engineStep(job, stepNames.roundEvents(round), (ctx) =>
    roundEventsStep(ctx, fence),
  );
  if (events.stop) return events.stop;
  const batchStop = await runBatches(job, round, events.batches);
  if (batchStop === "cancelled" || batchStop === "step_budget") return batchStop;
  const settle = await engineStep(job, stepNames.roundSettle(round), (ctx) =>
    roundSettleStep(ctx, { ...fence, batchStop }),
  );
  const stop = batchStop ?? settle.stop;
  if (!settle.narrativesDue || stop !== null) return stop;
  return (
    await engineStep(job, stepNames.roundNarratives(round), (ctx) =>
      roundNarrativesStep(ctx, fence),
    )
  ).stop;
}

/** D55: the auto-report's first event, then a dispatch request for the freed slot (start-run-group's `dispatch` step). */
export function followUpEvents(input: {
  readonly runGroupId: string;
  readonly runId: string;
  readonly dispatchCount: number;
  readonly reportId: string | null;
}): JobEvent[] {
  const report =
    input.reportId === null
      ? []
      : [
          jobEvent(
            "report/generate.requested",
            { reportId: input.reportId },
            eventIds.report(input.reportId, 1),
          ),
        ];
  return [
    ...report,
    jobEvent(
      "run/start.requested",
      { runGroupId: input.runGroupId },
      eventIds.runFollowUp(input.runId, input.dispatchCount),
    ),
  ];
}

function outcomeOf(status: string, stop: StopReason | null): JobOutcome {
  if (status === "completed") return { status: "completed" };
  if (status === "completed_partial")
    return { status: "completed_partial", ...(stop ? { reason: stop } : {}) };
  return status === "cancelled" ? { status: "cancelled" } : { status: "skipped", reason: status };
}

/** init → rounds → finalize, then the follow-ups as one memoised send (ARCHITECTURE §7.4, D55). */
export const runSimulation: JobDefinition<"run/replica.requested", JobEngine> = {
  id: "run-simulation",
  trigger: "run/replica.requested",
  retries: 3,
  cancelOnRunId: true,
  // Read when functions/index.ts builds the Inngest functions; the dispatcher enforces the same limit in the database.
  get concurrency() {
    return [{ limit: getEnv().MAX_CONCURRENT_RUNS }, { limit: 1, key: "event.data.runId" }];
  },
  subject: (data) => ({ kind: "run", id: data.runId }),
  async handler({ event, step, progress, engine }) {
    const { runId, runGroupId } = event.data;
    const scope = { step, progress, engine };
    // The fence is the event's dispatch; an event without one (sent before the field existed) is fenced on what init read.
    const init = await engineStep(scope, stepNames.init, (ctx) =>
      initRunStep(ctx, {
        runId,
        ...(event.data.dispatchCount ? { dispatchCount: event.data.dispatchCount } : {}),
      }),
    );
    if (init.stop)
      return init.stop === "done" ? { status: "skipped", reason: "done" } : { status: "cancelled" };
    const job: Replica = {
      ...scope,
      runId,
      dispatchCount: event.data.dispatchCount ?? init.dispatchCount,
    };
    let stop: StopReason | null = null;
    for (let round = init.startRound; round <= init.rounds && stop === null; round++)
      stop = await runRound(job, round);
    if (stop === "cancelled") return { status: "cancelled" };
    const done = await engineStep(job, stepNames.finalize, (ctx) =>
      finalizeRunStep(ctx, { runId, stop, dispatchCount: job.dispatchCount }),
    );
    if (done.fenced) return { status: "cancelled" }; // a newer dispatch owns the run: no follow-ups (review I1)
    await step.sendEvent(
      "follow-ups",
      followUpEvents({
        runGroupId,
        runId,
        dispatchCount: done.dispatchCount,
        reportId: done.reportId,
      }),
    );
    return outcomeOf(done.status, stop);
  },
  async onFailure({ event, error, engine }) {
    const { runId, runGroupId, dispatchCount } = event.data;
    const failed = await failRun(engine.ctx, {
      runId,
      error,
      ...(dispatchCount ? { dispatchCount } : {}),
    });
    if (failed.fenced) return; // the old dispatch's failure frees no slot and starts no report (review I1)
    await engine
      .driver()
      .enqueue(
        followUpEvents({
          runGroupId,
          runId,
          dispatchCount: failed.dispatchCount,
          reportId: failed.reportId,
        }),
      );
  },
};
