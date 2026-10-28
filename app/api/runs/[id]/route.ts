import { getRunView } from "@/features/runs/queries";
import { RunQuery } from "@/features/runs/schemas";
import { IdParams, withRoute } from "@/lib/utils/api";
import { matchesEtag, notModified } from "@/lib/utils/etag";

/** R19 */
export const GET = withRoute({
  params: IdParams,
  query: RunQuery,
  handler: async ({ params, query, request }) => {
    const { data, etag } = await getRunView(params.id, query);
    return matchesEtag(request, etag) ? notModified(etag) : { data, etag };
  },
});
