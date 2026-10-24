"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { IdParams, parseWith, runAction, type ApiResult } from "@/lib/utils/api";

import {
  createScenario,
  deleteScenario,
  updateScenario,
  type CreateScenarioResult,
  type DeleteScenarioResult,
  type UpdateScenarioResult,
} from "./commands";
import { loadExample, loadExamples, resetExample, resetExamples } from "./examples";
import { CreateScenarioBody, UpdateScenarioBody } from "./schemas";

const ExampleKey = z.string().min(1).max(80);
type ExampleLoad = { readonly scenarioId: string; readonly created: boolean };

export async function createScenarioAction(
  input: CreateScenarioBody,
): Promise<ApiResult<CreateScenarioResult>> {
  return runAction(async () => {
    const result = await createScenario(parseWith(CreateScenarioBody, input));
    revalidatePath("/");
    return result;
  });
}

export async function updateScenarioAction(
  id: string,
  patch: UpdateScenarioBody,
): Promise<ApiResult<UpdateScenarioResult>> {
  return runAction(async () => {
    const scenarioId = parseWith(IdParams, { id }).id;
    const result = await updateScenario(scenarioId, parseWith(UpdateScenarioBody, patch));
    revalidatePath(`/scenarios/${scenarioId}`);
    return result;
  });
}

export async function deleteScenarioAction(id: string): Promise<ApiResult<DeleteScenarioResult>> {
  return runAction(async () => {
    const result = await deleteScenario(parseWith(IdParams, { id }).id);
    revalidatePath("/");
    return result;
  });
}

/** Addendum G13 `loadExample(id)`: idempotent by example key. */
export async function loadExampleAction(exampleKey: string): Promise<ApiResult<ExampleLoad>> {
  return runAction(async () => {
    const { scenario, created } = await loadExample(parseWith(ExampleKey, exampleKey));
    revalidatePath("/");
    return { scenarioId: scenario.id, created };
  });
}

/** API.md §7.2 `loadExamplesAction`. */
export async function loadExamplesAction(): Promise<
  ApiResult<{ readonly scenarioIds: string[]; readonly created: number }>
> {
  return runAction(async () => {
    const result = await loadExamples();
    revalidatePath("/");
    return result;
  });
}

/** API.md §7.2 `resetExampleAction`: delete (jobs_active check) and load again. */
export async function resetExampleAction(exampleKey: string): Promise<ApiResult<ExampleLoad>> {
  return runAction(async () => {
    const { scenario, created } = await resetExample(parseWith(ExampleKey, exampleKey));
    revalidatePath("/");
    return { scenarioId: scenario.id, created };
  });
}

/** Addendum G13 `resetExamples()`. */
export async function resetExamplesAction(): Promise<
  ApiResult<{ readonly scenarioIds: string[] }>
> {
  return runAction(async () => {
    const result = await resetExamples();
    revalidatePath("/");
    return result;
  });
}
