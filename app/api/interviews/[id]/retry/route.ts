import { retryPanel } from "@/features/interviews/commands";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R29 */
export const POST = withRoute({
  params: IdParams,
  handler: async ({ params }) => ({ status: 202, data: await retryPanel(params.id) }),
});
