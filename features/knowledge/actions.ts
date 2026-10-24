"use server";

import { revalidatePath } from "next/cache";

import { IdParams, parseWith, runAction, type ApiResult } from "@/lib/utils/api";

import { startExtraction } from "./commands";

export async function startExtractionAction(
  scenarioId: string,
): Promise<ApiResult<{ readonly alreadyRunning: boolean }>> {
  return runAction(async () => {
    const id = parseWith(IdParams, { id: scenarioId }).id;
    const { alreadyRunning } = await startExtraction(id);
    revalidatePath(`/scenarios/${id}`);
    return { alreadyRunning };
  });
}
