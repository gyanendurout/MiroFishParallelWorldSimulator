import { z } from "zod";

import {
  getHealthReport,
  getSpendSummary,
  healthFailure,
  publicHealth,
} from "@/features/settings/queries";
import { hasAccess, withRoute } from "@/lib/utils/api";

const HealthQuery = z.object({ include: z.enum(["spend"]).optional() });

/**
 * R30 GET /api/health (API.md section 4.2): outside the access gate (proxy matcher and gate "open");
 * 200 with the report unless a component is down, then 503 with the report in `details`. With the
 * gate on, callers without a valid cookie see `{ status, access, time }` only (PD-10).
 * `?include=spend` adds the ledger spend summary for callers with access (addendum G1).
 */
export const GET = withRoute({
  gate: "open",
  query: HealthQuery,
  handler: async ({ request, query }) => {
    const report = await getHealthReport();
    const allowed = await hasAccess(request);
    const base = allowed ? report : publicHealth(report);
    const view =
      allowed && query.include === "spend" ? { ...base, spend: await getSpendSummary() } : base;
    const failure = healthFailure(report);
    if (!failure) return { data: view };
    return Response.json({ ok: false, error: { ...failure, details: view } }, { status: 503 });
  },
});
