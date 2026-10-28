import { getInterviewView } from "@/features/interviews/queries";
import { InterviewQuery } from "@/features/interviews/schemas";
import { IdParams, withRoute } from "@/lib/utils/api";
import { matchesEtag, notModified } from "@/lib/utils/etag";

/** R28 */
export const GET = withRoute({
  params: IdParams,
  query: InterviewQuery,
  handler: async ({ params, query, request }) => {
    const { data, etag } = await getInterviewView(params.id, query);
    return matchesEtag(request, etag) ? notModified(etag) : { data, etag };
  },
});
