import { createWorld } from "@/features/worlds/commands";
import { CreateWorldBody } from "@/features/worlds/schemas";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R10 - 201, or 200 replayed. */
export const POST = withRoute({
  params: IdParams,
  body: CreateWorldBody,
  handler: async ({ params, body }) => {
    const result = await createWorld(params.id, body);
    return { status: result.replayed ? 200 : 201, data: result };
  },
});
