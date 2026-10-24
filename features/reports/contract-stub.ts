/**
 * Contract stub (phase 4 plan §0.3 gate; remove when Lane B T3.3 lands, at the latest in T4.7.5).
 *
 * `getReportView` / R23 are not on main. These are the documented API.md R23 shapes (built from the real engine
 * schemas) plus the page-level composition the loader will build from several queries (scenario, run groups).
 * Chart data arrives only through `series` (see `ChartSources`): no second request.
 */
import type { ReportStatusValue } from "@/components/shared/status-pill";
import type { ReportAudit, BottomLine, Prediction, ReportSection, Verdict } from "@/lib/engine/schemas/report";

import type { ChartSources } from "./chart-data";

/** API.md R23 `ReportDto`. */
export type ReportDto = Readonly<{
  id: string;
  scenarioId: string;
  runGroupIds: readonly string[];
  template: string;
  status: ReportStatusValue;
  title: string;
  verdict: Verdict | null;
  bottomLine: BottomLine | null;
  sections: readonly ReportSection[];
  predictions: readonly Prediction[];
  audit: ReportAudit | null;
  isMock: boolean;
  costUsd: number;
  error: Readonly<{ code: string; message: string }> | null;
  createdAt: string;
  completedAt: string | null;
}>;

/** API.md R23 body. */
export type ReportViewDto = Readonly<{ report: ReportDto; series: ChartSources }>;

export type ReportGroupRef = Readonly<{ id: string; label: string; letter: string; worldId: string; baseSeed: number }>;

/** Everything the report page needs (PD-30). */
export type ReportPageData = ReportViewDto &
  Readonly<{
    scenario: Readonly<{ id: string; title: string; question: string }>;
    templateLabel: string;
    groups: readonly ReportGroupRef[];
    agents: number;
    days: number;
  }>;
