import { getRunPosts } from "@/features/runs/queries";
import { PostsQuery } from "@/features/runs/schemas";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R21 */
export const GET = withRoute({
  params: IdParams,
  query: PostsQuery,
  handler: async ({ params, query }) => ({ data: await getRunPosts(params.id, query) }),
});
