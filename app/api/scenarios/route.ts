import { createScenario } from "@/features/scenarios/commands";
import { listScenarios } from "@/features/scenarios/queries";
import { CreateScenarioBody, ListScenariosQuery } from "@/features/scenarios/schemas";
import { withRoute } from "@/lib/utils/api";

/** R1 — 201, or 200 with `replayed: true` for a repeated requestId. */
export const POST = withRoute({
  body: CreateScenarioBody,
  handler: async ({ body }) => {
    const result = await createScenario(body);
    return { status: result.replayed ? 200 : 201, data: result };
  },
});

/** R2 */
export const GET = withRoute({
  query: ListScenariosQuery,
  handler: async ({ query }) => ({ data: await listScenarios(query) }),
});
