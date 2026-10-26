import { resumeRunGroup } from "@/features/runs/commands";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R18 */
export const POST = withRoute({
  params: IdParams,
  handler: async ({ params }) => ({ status: 202, data: await resumeRunGroup(params.id) }),
});
