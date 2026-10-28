import "server-only";

import { getEnv } from "@/lib/config/env";
import {
  createOnce,
  getRepositories,
  type Repositories,
  type RunGroupRecord,
} from "@/lib/db/repositories";
import { createEngineContext, type ExampleRunGroupDraft } from "@/lib/engine";
import { RUN_PRESETS } from "@/lib/templates";
import type { CostEstimate, RunStatus } from "@/lib/engine/schemas";
import {
  toRunGroupDto,
  toRunSummaryDto,
  type RunGroupDto,
  type RunSummaryDto,
} from "@/lib/engine/schemas/dto";
import { cancelGroupJobs, resumeGroupJobs } from "@/lib/jobs/control";
import { getJobDriver } from "@/lib/jobs/driver";
import { enqueueFailure, enqueueOrFail } from "@/lib/jobs/enqueue";
import { eventIds } from "@/lib/jobs/events";
import {
  InvalidStateError,
  JobEnqueueError,
  LimitExceededError,
  isAppError,
} from "@/lib/utils/errors";

import { exampleEventInputs, planRunGroup, planSizeEstimate, type RunGroupPlan } from "./plan";
import { CreateRunGroupBody as CreateRunGroupBodySchema } from "./schemas";
import type { CreateRunGroupBody, EstimateBody } from "./schemas";

export type CreateRunGroupResult = {
  readonly runGroup: RunGroupDto;
  readonly runs: readonly RunSummaryDto[];
  readonly estimate: CostEstimate;
  readonly warnings: readonly string[];
  readonly replayed?: true;
};
export type EstimateResult = {
  readonly estimate: CostEstimate;
  readonly warnings: readonly string[];
};

/** MAX_QUEUED_RUNS bounds queued plus running replicas globally (API.md section 1.6): 429 when the new group would pass it. */
async function assertQueueRoom(tx: Repositories, replicas: number): Promise<void> {
  const queued = (await tx.runs.countActive()) + replicas;
  const max = getEnv().MAX_QUEUED_RUNS;
  if (queued > max) {
    throw new LimitExceededError(
      "Too many runs are waiting. Try again when some finish.",
      { limit: "MAX_QUEUED_RUNS", max, actual: queued },
      429,
    );
  }
}

async function insertRunGroup(
  repos: Repositories,
  plan: RunGroupPlan,
  requestId: string | undefined,
): Promise<RunGroupRecord> {
  if (plan.estimate.usd.group > plan.config.maxGroupCostUsd) {
    throw new LimitExceededError(
      "The estimated cost is above the group cap. Lower replicas or rounds, or raise the cap.",
      {
        limit: "group_cost_cap",
        max: plan.config.maxGroupCostUsd,
        actual: plan.estimate.usd.group,
      },
    );
  }
  return repos.transaction(async (tx) => {
    await assertQueueRoom(tx, plan.config.replicas);
    const { group } = await tx.runGroups.createWithReplicas({
      group: {
        scenarioId: plan.scenario.id,
        worldId: plan.world.id,
        label: plan.input.variant.label,
        variant: plan.input.variant,
        config: plan.config,
        baseSeed: plan.input.baseSeed ?? plan.scenario.seed,
        replicas: plan.config.replicas,
        autoReport: plan.input.autoReport,
        estimate: plan.estimate,
        clonedFromId: plan.input.clonedFromId ?? null,
        requestId: requestId ?? null,
      },
      events: plan.events,
      totalRounds: plan.totalRounds,
      now: new Date(),
    });
    await tx.jobEvents.appendStatus({
      scenarioId: plan.scenario.id,
      refType: "run_group",
      refId: group.id,
      from: null,
      to: "queued",
    });
    return group;
  });
}

async function markGroupFailed(repos: Repositories, group: RunGroupRecord): Promise<void> {
  const error = enqueueFailure("The run could not be started. Try again, or use Resume.");
  await repos.transaction(async (tx) => {
    for (const run of await tx.runs.listByGroup(group.id)) {
      await tx.runs.update(run.id, { status: "failed", error });
    }
    await tx.runGroups.update(group.id, { status: "failed", error });
    await tx.jobEvents.appendStatus({
      scenarioId: group.scenarioId,
      refType: "run_group",
      refId: group.id,
      from: "queued",
      to: "failed",
      reason: "job_enqueue_failed",
    });
  });
}

/** R14 - createRunGroup: plan, one transaction, then run/start.requested (event id run-start:<id>). */
export async function createRunGroup(input: CreateRunGroupBody): Promise<CreateRunGroupResult> {
  const repos = await getRepositories();
  const plans: RunGroupPlan[] = [];
  const { row, replayed } = await createOnce(
    input.requestId,
    (id) => repos.runGroups.findByRequestId(id),
    async () => {
      const plan = await planRunGroup(repos, input);
      plans.push(plan);
      return insertRunGroup(repos, plan, input.requestId);
    },
  );
  if (!replayed) {
    await enqueueOrFail(
      { name: "run/start.requested", id: eventIds.runStart(row.id), data: { runGroupId: row.id } },
      () => markGroupFailed(repos, row),
    );
  }
  const runs = await repos.runs.listByGroup(row.id);
  const result = {
    runGroup: toRunGroupDto(row),
    runs: runs.map(toRunSummaryDto),
    estimate: row.estimate,
    warnings: plans[0]?.warnings ?? [],
  };
  return replayed ? { ...result, replayed: true } : result;
}

/** R15 - pure estimate: an estimate above the cap is a warning here and a 422 in R14 (PD-26); `agents` selects the no-world form. */
export async function estimateRunGroupDraft(input: EstimateBody): Promise<EstimateResult> {
  if ("agents" in input) return planSizeEstimate(input);
  const plan = await planRunGroup(await getRepositories(), input);
  return { estimate: plan.estimate, warnings: plan.warnings };
}

type GroupState = { readonly id: string; readonly status: RunStatus };

/** R17 - optimistic cancel (ARCHITECTURE section 6.4): replicas show cancelled at once; idempotent; the DB flag stops every step. */
export async function cancelRunGroup(
  runGroupId: string,
): Promise<{ readonly runGroup: GroupState; readonly cancelled: number }> {
  const outcome = await cancelGroupJobs(
    { ctx: await createEngineContext(), driver: getJobDriver() },
    runGroupId,
  );
  return {
    runGroup: { id: runGroupId, status: outcome.status },
    cancelled: outcome.cancelledRunIds.length,
  };
}

/** R18 - failed/cancelled replicas back to queued, then the dispatcher hands out free slots (API.md section 6.4). */
export async function resumeRunGroup(
  runGroupId: string,
): Promise<{ readonly runGroup: GroupState; readonly resumed: readonly string[] }> {
  const deps = { ctx: await createEngineContext(), driver: getJobDriver() };
  const outcome = await resumeGroupJobs(deps, runGroupId).catch((error: unknown) => {
    throw isAppError(error) ? error : new JobEnqueueError(undefined, { cause: error });
  });
  if (outcome.resumedRunIds.length === 0) {
    throw new InvalidStateError(
      "Nothing to resume: no replica failed or was cancelled.",
      "nothing_to_resume",
      outcome.status,
    );
  }
  return { runGroup: { id: runGroupId, status: outcome.status }, resumed: outcome.resumedRunIds };
}

/**
 * FR-EX-03: one example variant as a `quick` run group (one replica, 8 half-day rounds) on a built world; events outside
 * that schedule are left out. Called by the composed `tryExampleAction` (features never import each other).
 */
export async function createExampleRunGroup(
  worldId: string,
  draft: ExampleRunGroupDraft,
  requestId?: string,
): Promise<CreateRunGroupResult> {
  const repos = await getRepositories();
  const actors = await repos.agents.listActors(worldId);
  const quick = RUN_PRESETS.quick;
  return createRunGroup(
    CreateRunGroupBodySchema.parse({
      worldId,
      variant: { label: draft.label, variables: draft.variables },
      config: { preset: "quick" },
      events: exampleEventInputs(draft.events, actors, quick.schedule),
      requestId,
    }),
  );
}
