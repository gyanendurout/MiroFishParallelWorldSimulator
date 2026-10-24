"use server";

import { revalidatePath } from "next/cache";

import { IdParams, parseWith, runAction, type ApiResult } from "@/lib/utils/api";

import { addSeeds, deleteSeed, type AddSeedsResult } from "./commands";
import { TextSeedBody, UrlSeedBody } from "./schemas";

export async function addTextSeedAction(
  scenarioId: string,
  input: TextSeedBody,
): Promise<ApiResult<AddSeedsResult>> {
  return runAction(async () => {
    const id = parseWith(IdParams, { id: scenarioId }).id;
    const body = parseWith(TextSeedBody, input);
    const result = await addSeeds(id, [{ kind: "text", text: body.text, title: body.title }]);
    revalidatePath(`/scenarios/${id}`);
    return result;
  });
}

export async function addUrlSeedAction(
  scenarioId: string,
  input: UrlSeedBody,
): Promise<ApiResult<AddSeedsResult>> {
  return runAction(async () => {
    const id = parseWith(IdParams, { id: scenarioId }).id;
    const result = await addSeeds(id, [{ kind: "url", url: parseWith(UrlSeedBody, input).url }]);
    revalidatePath(`/scenarios/${id}`);
    return result;
  });
}

export async function deleteSeedAction(
  seedId: string,
): Promise<ApiResult<{ readonly deleted: string; readonly knowledgeStale: boolean }>> {
  return runAction(async () => {
    const { deleted, knowledgeStale, scenarioId } = await deleteSeed(
      parseWith(IdParams, { id: seedId }).id,
    );
    revalidatePath(`/scenarios/${scenarioId}`);
    return { deleted, knowledgeStale };
  });
}
