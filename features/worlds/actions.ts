"use server";

import { revalidatePath } from "next/cache";

import { IdParams, parseWith, runAction, type ApiResult } from "@/lib/utils/api";

import { createWorld, rebuildWorld, updateWorldSpec } from "./commands";
import { CreateWorldBody } from "./schemas";

type Result<F extends (...args: never[]) => Promise<unknown>> = Promise<
  ApiResult<Awaited<ReturnType<F>>>
>;
const idOf = (id: string): string => parseWith(IdParams, { id }).id;

export async function createWorldAction(
  scenarioId: string,
  input: CreateWorldBody,
): Result<typeof createWorld> {
  return runAction(async () => {
    const id = idOf(scenarioId);
    const result = await createWorld(id, parseWith(CreateWorldBody, input));
    revalidatePath(`/scenarios/${id}`);
    return result;
  });
}

export async function updateWorldSpecAction(
  worldId: string,
  spec: unknown,
): Result<typeof updateWorldSpec> {
  return runAction(async () => {
    const result = await updateWorldSpec(idOf(worldId), spec);
    revalidatePath(`/scenarios/${result.world.scenarioId}`);
    return result;
  });
}

export async function rebuildWorldAction(worldId: string): Result<typeof rebuildWorld> {
  return runAction(async () => {
    const result = await rebuildWorld(idOf(worldId));
    revalidatePath(`/scenarios/${result.world.scenarioId}`);
    return result;
  });
}
