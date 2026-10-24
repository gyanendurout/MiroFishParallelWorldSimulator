"use client";

import { DotMeter } from "@/components/shared/dot-meter";
import { TableExport } from "@/components/shared/table-export";
import type { TableColumn } from "@/components/shared/table-format";
import { shortId } from "@/lib/utils/format";

import type { ReportDto } from "../contract-stub";
import { riskMeter } from "../report-model";

type Risk = NonNullable<ReportDto["sections"][number]["risks"]>[number];
const EXPORT_COLUMNS: readonly TableColumn[] = ["Risk", "Probability", "Impact", "Proximity", "Recoverability", "Leading indicator", "Mitigation"].map((label) => ({ key: label, label }));
const SCALES = ["probability", "impact", "proximity", "recoverability"] as const;
const CELL = "px-3 py-3 align-top @max-2xl:flex @max-2xl:justify-between @max-2xl:gap-3 @max-2xl:px-0 @max-2xl:py-1.5 @max-2xl:before:text-xs @max-2xl:before:text-muted-foreground @max-2xl:before:content-[attr(data-label)]";
const TONE = { probability: "warning", impact: "destructive", proximity: "warning", recoverability: "ink" } as const;
const titleCase = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** UI §11.4 risk register: ordinal dot meters with their word, leading indicator and mitigation. */
export function RiskRegister({ risks, reportId }: { readonly risks: readonly Risk[]; readonly reportId: string }) {
  if (risks.length === 0) return null;
  const rows = risks.map((risk) => ({
    Risk: risk.title,
    Probability: risk.probability,
    Impact: risk.impact,
    Proximity: risk.proximity,
    Recoverability: risk.recoverability,
    "Leading indicator": risk.leadingIndicator,
    Mitigation: risk.mitigation,
  }));
  return (
    <div className="my-8 @container relative overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="mb-3 text-left"><div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-md font-semibold">Risk register</span>
          <TableExport filename={`report-${shortId(reportId)}-risks.csv`} columns={EXPORT_COLUMNS} rows={rows} />
        </div></caption>
        <thead className="@max-2xl:sr-only">
          <tr className="border-b border-border-strong text-left text-xs text-muted-foreground">
            {["Risk", "Probability", "Impact", "Proximity", "Recoverability", "Leading indicator", "Mitigation"].map((label) => (
              <th key={label} scope="col" className="px-3 py-2 font-medium">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="@max-2xl:flex @max-2xl:flex-col">
          {risks.map((risk) => (
            <tr key={risk.title} className="border-b border-border @max-2xl:block @max-2xl:py-3">
              <td data-label="Risk" className={CELL}>
                <span>
                  <span className="block font-semibold">{risk.title}</span>
                  <span className="block text-ink-2">{risk.description}</span>
                </span>
              </td>
              {SCALES.map((scale) => (
                <td key={scale} data-label={titleCase(scale)} className={CELL}>
                  <DotMeter {...riskMeter(scale, risk[scale])} tone={TONE[scale]} />
                </td>
              ))}
              <td data-label="Leading indicator" className={CELL}>{risk.leadingIndicator}</td>
              <td data-label="Mitigation" className={CELL}>{risk.mitigation}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
