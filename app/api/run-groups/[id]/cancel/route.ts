import { cancelRunGroup } from "@/features/runs/commands";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R17 */
export const POST = withRoute({
  params: IdParams,
  handler: async ({ params }) => ({ data: await cancelRunGroup(params.id) }),
});
