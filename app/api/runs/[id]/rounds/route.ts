import { getRunRounds } from "@/features/runs/queries";
import { RoundsQuery } from "@/features/runs/schemas";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R20 */
export const GET = withRoute({
  params: IdParams,
  query: RoundsQuery,
  handler: async ({ params, query }) => ({ data: await getRunRounds(params.id, query) }),
});
