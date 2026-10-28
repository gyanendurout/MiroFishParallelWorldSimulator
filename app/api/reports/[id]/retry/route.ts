import { retryReport } from "@/features/reports/commands";
import { RetryReportBody } from "@/features/reports/schemas";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R25 */
export const POST = withRoute({
  params: IdParams,
  body: RetryReportBody,
  handler: async ({ params, body }) => ({ status: 202, data: await retryReport(params.id, body) }),
});
