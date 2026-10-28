import { getReportView } from "@/features/reports/queries";
import { IdParams, withRoute } from "@/lib/utils/api";
import { matchesEtag, notModified } from "@/lib/utils/etag";

/** R23 */
export const GET = withRoute({
  params: IdParams,
  handler: async ({ params, request }) => {
    const { data, etag } = await getReportView(params.id);
    return matchesEtag(request, etag) ? notModified(etag) : { data, etag };
  },
});
