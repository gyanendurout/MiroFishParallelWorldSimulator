import { deleteScenario, updateScenario } from "@/features/scenarios/commands";
import { getScenarioHub } from "@/features/scenarios/queries";
import { UpdateScenarioBody } from "@/features/scenarios/schemas";
import { IdParams, withRoute } from "@/lib/utils/api";
import { matchesEtag, notModified, payloadVersion, weakEtag } from "@/lib/utils/etag";

/** R3 — hub data and extraction polling; weak ETag (PD-8). */
export const GET = withRoute({
  params: IdParams,
  handler: async ({ params, request }) => {
    const hub = await getScenarioHub(params.id);
    const etag = weakEtag({
      updatedAt: new Date(hub.scenario.updatedAt),
      version: payloadVersion(hub),
    });
    return matchesEtag(request, etag) ? notModified(etag) : { data: hub, etag };
  },
});

/** R4 */
export const PATCH = withRoute({
  params: IdParams,
  body: UpdateScenarioBody,
  handler: async ({ params, body }) => ({ data: await updateScenario(params.id, body) }),
});

/** R5 — not idempotent by design: a second call is 404. */
export const DELETE = withRoute({
  params: IdParams,
  handler: async ({ params }) => ({ data: await deleteScenario(params.id) }),
});
