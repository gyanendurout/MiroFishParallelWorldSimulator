import { pillForRunStatus, type PillStatus } from "@/components/shared/status-pill";
import { formatRelativeTime, formatUsd } from "@/lib/utils/format";

import type { ScenarioSummaryDto } from "@/lib/engine/schemas/dto";
import { scenarioHref } from "@/lib/utils/routes";

export type ScenarioCardModel = Readonly<{
  id: string;
  href: string;
  title: string;
  question: string;
  templateLabel: string;
  pill: PillStatus;
  pillLabel?: string;
  footer: string;
  footerTone: "muted" | "destructive";
  costUsd: number;
  isExample: boolean;
}>;

const RUNNING = new Set(["queued", "running"]);

export function isScenarioRunning(summary: ScenarioSummaryDto): boolean {
  return summary.lastRunGroup !== null && RUNNING.has(summary.lastRunGroup.status);
}

export function scenarioPill(
  summary: ScenarioSummaryDto,
): Readonly<{ status: PillStatus; label?: string }> {
  if (summary.status === "draft") return { status: "draft" };
  if (summary.status === "ingesting") return { status: "mapping" };
  if (summary.status === "failed") return { status: "failed" };
  if (summary.lastRunGroup) return { status: pillForRunStatus(summary.lastRunGroup.status) };
  // PD-26: the summary carries no world status, so a scenario without runs reads "Ready".
  return { status: "ready", label: "Ready" };
}

export function orderDashboard(summaries: readonly ScenarioSummaryDto[]): Readonly<{
  featured: ScenarioSummaryDto | null;
  others: ScenarioSummaryDto[];
}> {
  const byRecency = summaries.toSorted((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const featured = byRecency.find(isScenarioRunning) ?? byRecency[0] ?? null;
  return { featured, others: byRecency.filter((s) => s.id !== featured?.id) };
}

function footerFor(
  summary: ScenarioSummaryDto,
  now: number,
): Pick<ScenarioCardModel, "footer" | "footerTone"> {
  if (summary.status === "draft") return { footer: "Draft · Continue setup", footerTone: "muted" };
  if (summary.lastRunGroup?.status === "failed") {
    return {
      footer: `Run ${summary.lastRunGroup.label} failed · Resume`,
      footerTone: "destructive",
    };
  }
  return { footer: formatRelativeTime(summary.updatedAt, { now }), footerTone: "muted" };
}

export function toScenarioCardModel(
  summary: ScenarioSummaryDto,
  { now, templateLabel }: Readonly<{ now: number; templateLabel: string }>,
): ScenarioCardModel {
  const pill = scenarioPill(summary);
  return {
    id: summary.id,
    href:
      summary.status === "draft"
        ? `/scenarios/new?draft=${summary.id}&step=2`
        : scenarioHref(summary.id),
    title: summary.title,
    question: summary.question,
    templateLabel,
    pill: pill.status,
    pillLabel: pill.label,
    costUsd: summary.costUsd,
    isExample: summary.exampleKey !== null,
    ...footerFor(summary, now),
  };
}

/** PD-26 / G9: "N scenarios · $X total" (no run counts or monthly cost in the summary DTO). */
export function dashboardStats(summaries: readonly ScenarioSummaryDto[]): string {
  const total = summaries.reduce((sum, s) => sum + s.costUsd, 0);
  const noun = summaries.length === 1 ? "scenario" : "scenarios";
  return `${summaries.length} ${noun} · ${formatUsd(total)} total`;
}
