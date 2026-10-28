import { rebuildWorld } from "@/features/worlds/commands";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R13 */
export const POST = withRoute({
  params: IdParams,
  handler: async ({ params }) => ({ status: 202, data: await rebuildWorld(params.id) }),
});
