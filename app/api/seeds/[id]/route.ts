import { deleteSeed } from "@/features/seeds/commands";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R7 */
export const DELETE = withRoute({
  params: IdParams,
  handler: async ({ params }) => {
    const { deleted, knowledgeStale } = await deleteSeed(params.id);
    return { data: { deleted, knowledgeStale } };
  },
});
