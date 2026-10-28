import { estimateRunGroupDraft } from "@/features/runs/commands";
import { EstimateBody } from "@/features/runs/schemas";
import { withRoute } from "@/lib/utils/api";

/** R15 - debounced by the replica slider (300 ms); also answers the no-world form `{ agents, replicas, schedule }` (addendum G8). */
export const POST = withRoute({
  body: EstimateBody,
  handler: async ({ body }) => ({ data: await estimateRunGroupDraft(body) }),
});
