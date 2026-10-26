import { createRunGroup } from "@/features/runs/commands";
import { CreateRunGroupBody } from "@/features/runs/schemas";
import { withRoute } from "@/lib/utils/api";

/** R14 - 201, or 200 replayed. */
export const POST = withRoute({
  body: CreateRunGroupBody,
  handler: async ({ body }) => {
    const result = await createRunGroup(body);
    return { status: result.replayed ? 200 : 201, data: result };
  },
});
