import { getHealthReport, healthFailure, publicHealth } from "@/features/settings/queries";
import { hasAccess, withRoute } from "@/lib/utils/api";

/**
 * R30 GET /api/health (API.md section 4.2): outside the access gate (proxy matcher and gate "open");
 * 200 with the report unless a component is down, then 503 with the report in `details`. With the
 * gate on, callers without a valid cookie see `{ status, access, time }` only (PD-10).
 */
export const GET = withRoute({
  gate: "open",
  handler: async ({ request }) => {
    const report = await getHealthReport();
    const view = (await hasAccess(request)) ? report : publicHealth(report);
    const failure = healthFailure(report);
    if (!failure) return { data: view };
    return Response.json({ ok: false, error: { ...failure, details: view } }, { status: 503 });
  },
});
