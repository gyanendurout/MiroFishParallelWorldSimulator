import { startExtraction } from "@/features/knowledge/commands";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R8 — body `{}` optional and ignored. */
export const POST = withRoute({
  params: IdParams,
  handler: async ({ params }) => ({ status: 202, data: await startExtraction(params.id) }),
});
