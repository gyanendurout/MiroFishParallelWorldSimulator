import { getAgentStates } from "@/features/runs/queries";
import { AgentStatesQuery } from "@/features/runs/schemas";
import { IdParams, withRoute } from "@/lib/utils/api";

/** G11 - per-replica agent state at `round=final|<n>`, cursor paginated. */
export const GET = withRoute({
  params: IdParams,
  query: AgentStatesQuery,
  handler: async ({ params, query }) => ({ data: await getAgentStates(params.id, query) }),
});
