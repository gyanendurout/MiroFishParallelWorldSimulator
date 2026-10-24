"use client";

import { useElementWidth } from "@/components/shared/use-element-width";

import { tickLabel, type ValueUnit } from "./axis";
import { VIZ } from "./palette";

export type LiftChartRow = Readonly<{
  id: string;
  label: string;
  detail: string;
  median: number | null;
  p10: number | null;
  p90: number | null;
  focus?: boolean;
  hollow?: boolean;
}>;
type LiftChartProps = Readonly<{
  rows: readonly LiftChartRow[];
  mode: "lift" | "level";
  unit: ValueUnit;
  domain: readonly [number, number];
}>;

const ROW = 32;
const LABEL = 136;
const AXIS = 24;
const PLOT_MIN = 120;
const PLOT_PAD = 16;
const BAND_HEIGHT = 6;
const DOT_RADIUS = 4;
const BAND_OPACITY = 0.35;

/** UI §11.4 forest plot: zero line in lift mode, 6 px band at 35% of the row colour, 8 px median dot with a 2 px surface ring; hollow = band includes 0. */
export function LiftChart({ rows, mode, unit, domain }: LiftChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const plot = Math.max(PLOT_MIN, width - LABEL - PLOT_PAD);
  const x = (value: number) => LABEL + ((value - domain[0]) / (domain[1] - domain[0])) * plot;
  const height = rows.length * ROW + AXIS;
  const ticks = mode === "lift" ? [domain[0], 0, domain[1]] : [domain[0], (domain[0] + domain[1]) / 2, domain[1]];
  return (
    <div ref={ref} className="w-full">
      {width > 0 ? (
        <svg width={width} height={height} aria-hidden>
          {mode === "lift" ? <line x1={x(0)} x2={x(0)} y1={0} y2={height - AXIS} stroke={VIZ.axis} /> : null}
          {rows.map((row, index) => {
            const y = index * ROW + ROW / 2;
            const color = row.focus ? VIZ.signal : VIZ.other;
            return (
              <g key={row.id}>
                <title>{`${row.label}: ${row.detail}`}</title>
                <text x={0} y={y} dominantBaseline="middle" fontSize={13} fill="var(--foreground)">
                  {row.label}
                </text>
                {row.p10 !== null && row.p90 !== null ? (
                  <rect x={x(row.p10)} y={y - BAND_HEIGHT / 2} width={Math.max(2, x(row.p90) - x(row.p10))} height={BAND_HEIGHT} rx={3} fill={color} fillOpacity={BAND_OPACITY} />
                ) : null}
                {row.median !== null ? (
                  <circle cx={x(row.median)} cy={y} r={DOT_RADIUS} fill={row.hollow ? VIZ.surface : color} stroke={row.hollow ? color : VIZ.surface} strokeWidth={2} />
                ) : null}
              </g>
            );
          })}
          {ticks.map((tick) => (
            <text key={tick} x={x(tick)} y={height - 6} textAnchor="middle" fontSize={12} fill="var(--muted-foreground)">
              {tickLabel(unit, tick)}
            </text>
          ))}
        </svg>
      ) : null}
    </div>
  );
}
