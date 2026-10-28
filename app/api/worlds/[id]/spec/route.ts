import { updateWorldSpec } from "@/features/worlds/commands";
import { UpdateWorldSpecBody } from "@/features/worlds/schemas";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R12 - 202 rebuilt in place, 201 new world. */
export const PATCH = withRoute({
  params: IdParams,
  body: UpdateWorldSpecBody,
  handler: async ({ params, body }) => {
    const result = await updateWorldSpec(params.id, body.spec);
    return { status: result.mode === "new_world" ? 201 : 202, data: result };
  },
});
