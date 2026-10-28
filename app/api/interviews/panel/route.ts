import { createPanel } from "@/features/interviews/commands";
import { CreatePanelBody } from "@/features/interviews/schemas";
import { withRoute } from "@/lib/utils/api";

/** R27 - 201, or 200 replayed and for `dryRun` (estimate only, nothing created). */
export const POST = withRoute({
  body: CreatePanelBody,
  handler: async ({ body }) => {
    const result = await createPanel(body);
    return { status: "interview" in result && !result.replayed ? 201 : 200, data: result };
  },
});
