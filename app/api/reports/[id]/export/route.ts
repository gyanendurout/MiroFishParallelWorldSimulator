import { exportReport } from "@/features/reports/export";
import { ExportQuery } from "@/features/reports/schemas";
import { IdParams, withRoute } from "@/lib/utils/api";

/** R24 - a download; errors before the body use the JSON envelope. Filenames are slugs, so the header needs no escaping. */
export const GET = withRoute({
  params: IdParams,
  query: ExportQuery,
  handler: async ({ params, query }) => {
    const file = await exportReport(params.id, query);
    return new Response(file.body, {
      headers: {
        "content-type": file.contentType,
        "content-disposition": `attachment; filename="${file.filename}"`,
      },
    });
  },
});
