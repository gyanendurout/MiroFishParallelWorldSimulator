import { createReport } from "@/features/reports/commands";
import { CreateReportBody } from "@/features/reports/schemas";
import { withRoute } from "@/lib/utils/api";

/** R22 - 201, or 200 replayed. */
export const POST = withRoute({
  body: CreateReportBody,
  handler: async ({ body }) => {
    const result = await createReport(body);
    return { status: result.replayed ? 200 : 201, data: result };
  },
});
