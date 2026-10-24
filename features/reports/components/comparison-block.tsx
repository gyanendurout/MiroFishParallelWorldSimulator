"use client";

import type { LiftRow } from "../chart-data";
import type { ReportGroupRef } from "../contract-stub";
import { METRIC_LABEL } from "../comparison-model";
import { ComparisonTable } from "./comparison-table";
import { LiftsFigure } from "./spec-figures";

type ComparisonBlockProps = Readonly<{
  lifts: readonly LiftRow[];
  groups: readonly ReportGroupRef[];
  reportId: string;
  primaryMetric: string;
  written: boolean;
  focus: string | null;
  figureNumber: number;
}>;

/** §2 in comparison mode: the lift table, then the forest plot for the primary metric (focus variant in signal). */
export function ComparisonBlock({ lifts, groups, reportId, primaryMetric, written, focus, figureNumber }: ComparisonBlockProps) {
  const rows = lifts.filter((lift) => lift.metric === primaryMetric);
  const label = METRIC_LABEL[primaryMetric] ?? primaryMetric;
  const baseline = groups[0];
  return (
    <div className="flex flex-col gap-4">
      <ComparisonTable lifts={lifts} groups={groups} reportId={reportId} primaryMetric={primaryMetric} written={written} />
      {written && rows.length > 0 ? (
        <LiftsFigure
          frame={{
            id: "fig-lift",
            figureLabel: `Fig. ${figureNumber}`,
            title: `Lift on ${label.toLowerCase()} against ${baseline?.letter ?? "A"}`,
            caption: "○ band includes 0: no clear difference.",
            source: `Lift vs ${baseline?.label ?? ""}, 10–90% band over paired replicas`,
            csvFilename: `report-lift-${primaryMetric}.csv`,
          }}
          rows={rows}
          focus={focus}
        />
      ) : null}
    </div>
  );
}
