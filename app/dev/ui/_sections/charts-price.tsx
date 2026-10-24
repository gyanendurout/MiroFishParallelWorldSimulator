"use client";

import { ChartFigure } from "@/components/charts/chart-figure";
import { DemandCurveChart } from "@/components/charts/demand-curve-chart";
import { revenueRows } from "@/components/charts/price-model";
import { PSM_LINES, PsmChart } from "@/components/charts/psm-chart";
import { formatPercent, formatPrice } from "@/lib/utils/format";

import {
  GG_DEMAND,
  GG_LADDER,
  GG_PEAK,
  PSM_CURVES,
  PSM_POINTS,
  TESTED_PRICE,
} from "../_samples-price";
import { Specimen } from "./specimen";

const PSM_HEIGHT = 320;
const GG_HEIGHT = 380;
const price = (value: number | null): string => (value === null ? "—" : formatPrice(value));

function PsmSpecimen() {
  const legend = PSM_LINES.map((line) => ({
    id: line.key,
    label: line.label,
    color: line.color,
    mark: "line" as const,
  }));
  const table = {
    caption: "Price sensitivity curves",
    columns: [
      { key: "price", label: "Price", sortKey: "price__sort" },
      ...PSM_LINES.map((line) => ({
        key: line.key,
        label: line.label,
        numeric: true,
        sortKey: `${line.key}__sort`,
      })),
    ],
    rows: PSM_CURVES.map((curve) => ({
      price: formatPrice(curve.price),
      price__sort: curve.price,
      ...Object.fromEntries(
        PSM_LINES.flatMap((line) => [
          [line.key, formatPercent(curve[line.key])],
          [`${line.key}__sort`, curve[line.key]],
        ]),
      ),
    })),
  };
  const { pmc, opp, ipp, pme } = PSM_POINTS;
  return (
    <Specimen
      name="Price sensitivity (PSM)"
      note="Four ramp lines with end labels, the acceptable range as a world band, signal markers."
      className="block"
    >
      <ChartFigure
        id="fig-psm"
        figureLabel="Fig. 8"
        title={`Acceptable prices run ${price(pmc)}–${price(pme)}`}
        subtitle="Van Westendorp · n = 74 · 6 excluded (out of order)"
        legend={legend}
        caption="Crossings use the four-curve convention: PMC = too cheap × getting expensive, OPP = too cheap × too expensive, IPP = bargain × getting expensive, PME = too expensive × bargain."
        source="Run B · price panel · Day 9"
        summary={`The acceptable range runs from ${price(pmc)} to ${price(pme)}; the optimal price point is ${price(opp)} and the indifference point ${price(ipp)}.`}
        table={table}
        csvFilename="price-sensitivity.csv"
        height={PSM_HEIGHT}
      >
        <PsmChart
          curves={PSM_CURVES}
          points={PSM_POINTS}
          testedPrice={TESTED_PRICE}
          height={PSM_HEIGHT}
        />
      </ChartFigure>
    </Specimen>
  );
}

function GaborGrangerSpecimen() {
  const rows = revenueRows(GG_LADDER, GG_DEMAND, GG_PEAK);
  const table = {
    caption: "Gabor-Granger ladder",
    columns: [
      { key: "price", label: "Price", sortKey: "price__sort" },
      { key: "demand", label: "Would buy", numeric: true, sortKey: "demand__sort" },
      { key: "revenue", label: "Revenue index", numeric: true },
    ],
    rows: rows.map((row) => ({
      price: formatPrice(row.price),
      price__sort: row.price,
      demand: formatPercent(row.demand),
      demand__sort: row.demand,
      revenue: row.revenue,
    })),
  };
  return (
    <Specimen
      name="Gabor-Granger"
      note="Two panels on one price axis, never a dual axis; the revenue peak in signal."
      className="block"
    >
      <ChartFigure
        id="fig-gg"
        figureLabel="Fig. 9"
        title={`Revenue peaks at ${formatPrice(GG_PEAK)}`}
        subtitle="Share who would buy at each ladder price, n = 80 agents"
        source="Run B · price panel · Day 9"
        summary={`Demand falls from 60% at $199 to 20% at $333; revenue peaks at ${formatPrice(GG_PEAK)}.`}
        table={table}
        csvFilename="gabor-granger.csv"
        height={GG_HEIGHT}
      >
        <DemandCurveChart
          ladder={GG_LADDER}
          demand={GG_DEMAND}
          revenueMaxPrice={GG_PEAK}
          testedPrice={TESTED_PRICE}
        />
      </ChartFigure>
    </Specimen>
  );
}

/** Price-panel charts for the /dev/ui charts section. */
export function PriceChartsSpecimens() {
  return (
    <>
      <PsmSpecimen />
      <GaborGrangerSpecimen />
    </>
  );
}
