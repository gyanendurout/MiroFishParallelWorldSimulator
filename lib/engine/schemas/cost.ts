import { z } from "zod";

import { IsoDateTimeSchema, UsdSchema } from "./common";

/** `run_groups.estimate` (ENGINE.md section 16.3). */
export const CostEstimateSchema = z.object({
  agentCalls: z.int().min(0),
  analystCalls: z.int().min(0),
  writerCalls: z.int().min(0),
  inputTokens: z.int().min(0),
  cachedInputTokens: z.int().min(0),
  outputTokens: z.int().min(0),
  usd: z.object({ perReplica: UsdSchema, group: UsdSchema, report: UsdSchema }),
  wallClockMinutes: z.number().min(0),
  priceTableVersion: z.string().min(1),
  computedAt: IsoDateTimeSchema,
});
export type CostEstimate = z.infer<typeof CostEstimateSchema>;
