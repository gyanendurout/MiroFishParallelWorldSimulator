import { sparklinePath, sparklinePoints } from "./transforms";

const SPARK_POINTS = 12;

type SparklineProps = Readonly<{
  values: readonly (number | null)[];
  width?: number;
  height?: number;
}>;

/** 12-point trend in the de-emphasis hue with the current point in world (dataviz stat tile, UI §5.4). */
export function Sparkline({ values, width = 72, height = 20 }: SparklineProps) {
  const points = sparklinePoints(values.slice(-SPARK_POINTS), width, height);
  const current = points.findLast((point) => point !== null) ?? null;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden
      className="shrink-0 overflow-visible"
    >
      <path
        d={sparklinePath(points)}
        fill="none"
        stroke="var(--viz-other)"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {current ? <circle cx={current.x} cy={current.y} r={2.5} fill="var(--world)" /> : null}
    </svg>
  );
}
