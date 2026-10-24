"use client";

import { ChartFigure } from "@/components/charts/chart-figure";
import { DataTable } from "@/components/charts/data-table";
import { DemandCurveChart } from "@/components/charts/demand-curve-chart";
import { demandTable, psmTable, revenueRows } from "@/components/charts/price-model";
import { PSM_LINES, PsmChart } from "@/components/charts/psm-chart";
import { TableExport } from "@/components/shared/table-export";
import { formatPercent, formatPrice } from "@/lib/utils/format";

import type { GgResult, PanelQuestion, PsmResult as PsmResultDto } from "../contract-stub";
import { acceptableRange, PSM_POINT_COLUMNS, psmPointRows, psmSubtitle } from "../results-model";

const PSM_HEIGHT = 320;
const GG_HEIGHT = 380;
const price = (value: number | null): string => (value === null ? "—" : formatPrice(value));

type CommonProps = Readonly<{
  number: number;
  question: PanelQuestion;
  source: string;
  testedPrice?: number;
}>;

const PSM_CAPTION =
  "Crossings use the four-curve convention: PMC = too cheap × getting expensive, OPP = too cheap × too expensive, IPP = bargain × getting expensive, PME = too expensive × bargain.";

/** Van Westendorp: the four curves with PMC/OPP/IPP/PME markers, the acceptable range, and the points as a table. */
export function PsmResult({ psm, number, question, source, testedPrice }: CommonProps & Readonly<{ psm: PsmResultDto }>) {
  const points = { pmc: psm.pmc, opp: psm.opp, ipp: psm.ipp, pme: psm.pme };
  const range = acceptableRange(points, formatPrice);
  const legend = PSM_LINES.map((line) => ({ id: line.key, label: line.label, color: line.color, mark: "line" as const }));
  const pointRows = psmPointRows(points, formatPrice);
  return (
    <div className="flex flex-col gap-4">
      <ChartFigure
        id={`fig-q-${question.id}`}
        figureLabel={`Question ${number}`}
        title={range ? `Acceptable prices run ${price(psm.pmc)}–${price(psm.pme)}` : "Price sensitivity"}
        subtitle={`Van Westendorp · ${psmSubtitle(psm)}`}
        legend={legend}
        caption={PSM_CAPTION}
        source={source}
        summary={`${range ?? "No acceptable range could be computed"}; the optimal price point is ${price(psm.opp)} and the indifference point ${price(psm.ipp)}.`}
        table={psmTable(psm.curves, points)}
        csvFilename="price-sensitivity.csv"
        height={PSM_HEIGHT}
      >
        <PsmChart curves={psm.curves} points={points} testedPrice={testedPrice} height={PSM_HEIGHT} />
      </ChartFigure>
      {psm.warning ? <p className="text-sm text-ink-2">{psm.warning}</p> : null}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-md font-semibold">{range ?? "No acceptable range"}</p>
          <TableExport filename="price-points.csv" columns={PSM_POINT_COLUMNS} rows={pointRows} />
        </div>
        <DataTable table={{ caption: "Van Westendorp price points", columns: PSM_POINT_COLUMNS, rows: pointRows }} />
      </div>
    </div>
  );
}

/** Gabor-Granger: demand and revenue index on one price axis, the revenue peak named in the caption. */
export function GaborGrangerResult({ gg, number, question, source, testedPrice }: CommonProps & Readonly<{ gg: GgResult }>) {
  const rows = revenueRows(gg.ladder, gg.demand, gg.revenueMaxPrice);
  const peak = gg.revenueMaxPrice;
  const first = gg.demand[0];
  const last = gg.demand.at(-1);
  return (
    <ChartFigure
      id={`fig-q-${question.id}`}
      figureLabel={`Question ${number}`}
      title={peak === null ? "Demand by price" : `Revenue peaks at ${formatPrice(peak)}`}
      subtitle={`Share who would buy at each ladder price · n = ${gg.n}`}
      caption={peak === null ? undefined : `Revenue peak ${formatPrice(peak)}`}
      source={source}
      summary={`Demand falls from ${formatPercent(first ?? 0)} at ${price(gg.ladder[0] ?? null)} to ${formatPercent(last ?? 0)} at ${price(gg.ladder.at(-1) ?? null)}; ${peak === null ? "no revenue peak" : `revenue peaks at ${formatPrice(peak)}`}.`}
      table={demandTable(rows)}
      csvFilename="gabor-granger.csv"
      height={GG_HEIGHT}
    >
      <DemandCurveChart ladder={gg.ladder} demand={gg.demand} revenueMaxPrice={peak} testedPrice={testedPrice} />
    </ChartFigure>
  );
}
