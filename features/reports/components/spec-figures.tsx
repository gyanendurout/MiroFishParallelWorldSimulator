"use client";

import { formatBandRange, formatValue, type ValueUnit } from "@/components/charts/axis";
import { toShareOfVoiceBars } from "@/components/charts/bars-model";
import { ChartFigure } from "@/components/charts/chart-figure";
import { DemandCurveChart } from "@/components/charts/demand-curve-chart";
import { liftDomain, liftText, isHollow } from "@/components/charts/lift-model";
import { LiftChart, type LiftChartRow } from "@/components/charts/lift-chart";
import { demandTable, psmTable, revenueRows } from "@/components/charts/price-model";
import { PSM_LINES, PsmChart } from "@/components/charts/psm-chart";
import { rankedBarsHeight } from "@/components/charts/ranked-bar-chart";
import { ShareOfVoiceChart } from "@/components/charts/share-of-voice-chart";
import { formatPercent, formatPrice } from "@/lib/utils/format";

import type { GgLike, LevelRow, LiftRow, PsmLike, SovLike } from "../chart-data";

export type FigureFrame = Readonly<{ id: string; figureLabel: string; title: string; caption: string; source: string; csvFilename: string }>;

const PSM_HEIGHT = 320;
const GG_HEIGHT = 380;
const price = (value: number | null): string => (value === null ? "—" : formatPrice(value));
const LEVEL_DOMAIN: Partial<Record<ValueUnit, readonly [number, number]>> = { share: [0, 1], score: [-1, 1] };

export function PsmFigure({ frame, psm }: { readonly frame: FigureFrame; readonly psm: PsmLike }) {
  const legend = PSM_LINES.map((line) => ({ id: line.key, label: line.label, color: line.color, mark: "line" as const }));
  const points = { pmc: psm.pmc, opp: psm.opp, ipp: psm.ipp, pme: psm.pme };
  return (
    <ChartFigure
      {...frame}
      legend={legend}
      summary={`The acceptable range runs from ${price(psm.pmc)} to ${price(psm.pme)}; the optimal price point is ${price(psm.opp)} and the indifference point ${price(psm.ipp)}.`}
      table={psmTable(psm.curves, points)}
      height={PSM_HEIGHT}
    >
      <PsmChart curves={psm.curves} points={points} height={PSM_HEIGHT} />
    </ChartFigure>
  );
}

export function DemandFigure({ frame, gg }: { readonly frame: FigureFrame; readonly gg: GgLike }) {
  const rows = revenueRows(gg.ladder, gg.demand, gg.revenueMaxPrice);
  return (
    <ChartFigure
      {...frame}
      summary={`Demand falls from ${formatPercent(gg.demand[0] ?? 0)} at ${price(gg.ladder[0] ?? null)} to ${formatPercent(gg.demand.at(-1) ?? 0)} at ${price(gg.ladder.at(-1) ?? null)}${gg.revenueMaxPrice === null ? "" : `; revenue peaks at ${price(gg.revenueMaxPrice)}`}.`}
      table={demandTable(rows)}
      height={GG_HEIGHT}
    >
      <DemandCurveChart ladder={gg.ladder} demand={gg.demand} revenueMaxPrice={gg.revenueMaxPrice} />
    </ChartFigure>
  );
}

export function SovFigure({ frame, sov }: { readonly frame: FigureFrame; readonly sov: SovLike }) {
  const labels = Object.fromEntries(Object.keys(sov.shares).map((key) => [key, key]));
  const bars = toShareOfVoiceBars(sov.shares, labels, sov.subject);
  const lead = bars[0];
  return (
    <ChartFigure
      {...frame}
      summary={lead ? `${lead.label} held ${formatPercent(lead.value)} of brand mentions.` : "No brand was mentioned."}
      table={{
        caption: frame.title,
        columns: [{ key: "brand", label: "Brand" }, { key: "share", label: "Share", numeric: true, sortKey: "share__sort" }],
        rows: bars.map((bar) => ({ brand: bar.label, share: formatPercent(bar.value), share__sort: bar.value })),
      }}
      height={rankedBarsHeight(bars.length)}
    >
      <ShareOfVoiceChart shares={sov.shares} labels={labels} subjectKey={sov.subject} />
    </ChartFigure>
  );
}

/** Segment levels: one row per series, median dot + band, no zero line. */
export function LevelsFigure({ frame, rows, unit }: { readonly frame: FigureFrame; readonly rows: readonly LevelRow[]; readonly unit: ValueUnit }) {
  const domain = LEVEL_DOMAIN[unit] ?? ([0, Math.max(1, ...rows.map((row) => row.p90 ?? row.median ?? 0))] as const);
  const chartRows: LiftChartRow[] = rows.map((row) => ({
    id: row.id,
    label: row.label,
    detail: row.median === null ? "no data" : `${formatValue(unit, row.median)}${row.p10 !== null && row.p90 !== null ? ` (${formatBandRange(unit, row.p10, row.p90)})` : ""}`,
    median: row.median,
    p10: row.p10,
    p90: row.p90,
  }));
  return (
    <ChartFigure
      {...frame}
      summary={chartRows.map((row) => `${row.label}: ${row.detail}`).join("; ")}
      table={{
        caption: frame.title,
        columns: [{ key: "label", label: "Segment" }, { key: "detail", label: "Median (10–90%)" }],
        rows: chartRows.map((row) => ({ label: row.label, detail: row.detail })),
      }}
      height={chartRows.length * 32 + 24}
    >
      <LiftChart rows={chartRows} mode="level" unit={unit} domain={domain} />
    </ChartFigure>
  );
}

/** Lift forest plot: one row per variant, zero line, hollow dot when the band includes 0. */
export function LiftsFigure({ frame, rows, focus }: { readonly frame: FigureFrame; readonly rows: readonly LiftRow[]; readonly focus: string | null }) {
  const chartRows: LiftChartRow[] = rows.map((row) => ({
    id: `${row.metric}:${row.variant}`,
    label: `Variant ${row.variant}`,
    detail: liftText(row),
    median: row.median,
    p10: row.p10,
    p90: row.p90,
    focus: row.variant === focus,
    hollow: isHollow(row),
  }));
  return (
    <ChartFigure
      {...frame}
      legend={[]}
      summary={chartRows.map((row) => `${row.label}: ${row.detail}`).join("; ")}
      table={{
        caption: frame.title,
        columns: [{ key: "variant", label: "Variant" }, { key: "lift", label: "Lift (10–90%)" }, { key: "class", label: "Classification" }],
        rows: rows.map((row) => ({ variant: row.variant, lift: liftText(row), class: row.classification.replaceAll("_", " ") })),
      }}
      height={chartRows.length * 32 + 24}
    >
      <LiftChart rows={chartRows} mode="lift" unit={rows[0]?.kind === "delta" ? "score" : "share"} domain={liftDomain(rows)} />
    </ChartFigure>
  );
}
