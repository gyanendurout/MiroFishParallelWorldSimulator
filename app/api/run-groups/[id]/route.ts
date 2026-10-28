import { expandRunGroup, loadRunGroupSnapshot, runGroupEtag } from "@/features/runs/queries";
import { IdParams, withRoute } from "@/lib/utils/api";
import { matchesEtag, notModified } from "@/lib/utils/etag";

/** R16 */
export const GET = withRoute({
  params: IdParams,
  handler: async ({ params, request }) => {
    const snapshot = await loadRunGroupSnapshot(params.id);
    const etag = runGroupEtag(snapshot);
    return matchesEtag(request, etag)
      ? notModified(etag)
      : { data: await expandRunGroup(snapshot), etag };
  },
});
