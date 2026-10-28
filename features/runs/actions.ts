"use server";

import { revalidatePath } from "next/cache";

import { IdParams, parseWith, runAction, type ApiResult } from "@/lib/utils/api";

import { cancelRunGroup, createRunGroup, estimateRunGroupDraft, resumeRunGroup } from "./commands";
import { getVariantDraft } from "./queries";
import { CreateRunGroupBody, EstimateBody } from "./schemas";

type Result<F extends (...args: never[]) => Promise<unknown>> = Promise<
  ApiResult<Awaited<ReturnType<F>>>
>;
const idOf = (id: string): string => parseWith(IdParams, { id }).id;

export async function createRunGroupAction(
  input: CreateRunGroupBody,
): Result<typeof createRunGroup> {
  return runAction(async () => {
    const result = await createRunGroup(parseWith(CreateRunGroupBody, input));
    revalidatePath(`/runs/${result.runGroup.id}`);
    revalidatePath(`/scenarios/${result.runGroup.scenarioId}`);
    return result;
  });
}

/** R15 as an action: the world form or the no-world `{ agents, replicas, schedule }` form (addendum G8). */
export async function estimateRunGroupAction(
  input: EstimateBody,
): Result<typeof estimateRunGroupDraft> {
  return runAction(async () => estimateRunGroupDraft(parseWith(EstimateBody, input)));
}

export async function cancelRunGroupAction(runGroupId: string): Result<typeof cancelRunGroup> {
  return runAction(async () => {
    const id = idOf(runGroupId);
    const result = await cancelRunGroup(id);
    revalidatePath(`/runs/${id}`);
    return result;
  });
}

export async function resumeRunGroupAction(runGroupId: string): Result<typeof resumeRunGroup> {
  return runAction(async () => {
    const id = idOf(runGroupId);
    const result = await resumeRunGroup(id);
    revalidatePath(`/runs/${id}`);
    return result;
  });
}

export async function draftVariantAction(runGroupId: string): Result<typeof getVariantDraft> {
  return runAction(async () => getVariantDraft(idOf(runGroupId)));
}
