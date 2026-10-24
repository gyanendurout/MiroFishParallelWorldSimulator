import { getKnowledgeGraph } from "@/features/knowledge/queries";
import { GraphQuery } from "@/features/knowledge/schemas";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R9 */
export const GET = withRoute({
  params: IdParams,
  query: GraphQuery,
  handler: async ({ params, query }) => ({ data: await getKnowledgeGraph(params.id, query) }),
});
