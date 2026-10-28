"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";

import { IdParams, parseWith, runAction, type ApiResult } from "@/lib/utils/api";

import { createPanel, retryPanel } from "./commands";
import { CreatePanelBody } from "./schemas";

type Result<F extends (...args: never[]) => Promise<unknown>> = Promise<
  ApiResult<Awaited<ReturnType<F>>>
>;

/** Chat uses R26 directly (useChat); panels go through actions (API.md section 7.2). `dryRun: true` returns `{ estimate }` only. */
export async function createPanelAction(input: z.input<typeof CreatePanelBody>): Result<typeof createPanel> {
  return runAction(async () => {
    const result = await createPanel(parseWith(CreatePanelBody, input));
    if ("interview" in result) revalidatePath(`/runs/${result.interview.runGroupId}/interview`);
    return result;
  });
}

export async function retryPanelAction(interviewId: string): Result<typeof retryPanel> {
  return runAction(async () => {
    const result = await retryPanel(parseWith(IdParams, { id: interviewId }).id);
    revalidatePath(`/runs/${result.interview.runGroupId}/interview`);
    return result;
  });
}
