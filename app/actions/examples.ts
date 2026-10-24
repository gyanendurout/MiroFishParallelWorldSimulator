"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { startExtraction } from "@/features/knowledge/commands";
import { tryExample, type TryExampleResult } from "@/features/scenarios/examples";
import { parseWith, runAction, type ApiResult } from "@/lib/utils/api";

/**
 * Addendum G13 `tryExample(id)`, composed here because it spans two features (scenarios and
 * knowledge), which never import each other (DESIGN.md 2.3).
 */
const TryExampleInput = z.object({
  exampleKey: z.string().min(1).max(80),
  confirmLiveCost: z.boolean().optional(),
});

export async function tryExampleAction(
  exampleKey: string,
  options: { readonly confirmLiveCost?: boolean } = {},
): Promise<ApiResult<TryExampleResult>> {
  return runAction(async () => {
    const input = parseWith(TryExampleInput, { exampleKey, ...options });
    const result = await tryExample(
      input.exampleKey,
      { confirmLiveCost: input.confirmLiveCost },
      startExtraction,
    );
    revalidatePath("/");
    revalidatePath(`/scenarios/${result.scenarioId}`);
    return result;
  });
}
