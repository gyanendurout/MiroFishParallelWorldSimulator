import { getWorldView } from "@/features/worlds/queries";
import { WorldQuery } from "@/features/worlds/schemas";
import { IdParams, withRoute } from "@/lib/utils/api";
import { matchesEtag, notModified } from "@/lib/utils/etag";

/** R11 */
export const GET = withRoute({
  params: IdParams,
  query: WorldQuery,
  handler: async ({ params, query, request }) => {
    const { data, etag } = await getWorldView(params.id, query);
    return matchesEtag(request, etag) ? notModified(etag) : { data, etag };
  },
});
