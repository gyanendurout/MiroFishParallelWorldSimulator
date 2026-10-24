"use server";

/**
 * TEMPORARY stand-in for `features/reports/actions.ts` (Lane B T3.3; API.md R22, §7.2): answers with the standard
 * error envelope. Switching the import to `./actions` is the whole removal (T4.7.5 at the latest).
 */
import type { ApiResult } from "@/lib/utils/api";
import { InternalError } from "@/lib/utils/errors";

const NOT_READY = "Writing reports isn’t available yet.";

export async function createReportAction(input: {
  readonly runGroupIds: readonly string[];
  readonly template: string;
}): Promise<ApiResult<{ report: { id: string } }>> {
  void input;
  return new InternalError(NOT_READY, undefined, 503).toEnvelope();
}

/** Contract stub for R25 (`retryReportAction`, Lane B T3.3). */
export async function retryReportAction(
  reportId: string,
  sectionIds?: readonly string[],
): Promise<ApiResult<{ report: { id: string } }>> {
  void reportId;
  void sectionIds;
  return new InternalError("Retrying sections isn’t available yet.", undefined, 503).toEnvelope();
}
