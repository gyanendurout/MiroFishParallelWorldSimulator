"use client";

import { usePlotArea, useXAxisScale, useYAxisScale } from "recharts";

import { END_LABEL_FONT_PX, END_LABEL_GAP, spreadWithin, type EndLabelSpec } from "./label-layout";
import { VIZ } from "./palette";

const LINE_PX = END_LABEL_FONT_PX + 2;
const BASELINE_SHIFT = END_LABEL_FONT_PX / 3; // centres 12 px text on its y
const INSIDE_OFFSET = 12; // inside the plot a label sits this far from its point, towards the middle
const DOT_CLEARANCE = 6; // 4 px end dot plus its 2 px ring
const LEADER_MIN_SHIFT = 3;

/**
 * "margin": labels right of the line ends, in the plot margin, with a leader line when a collision moves one.
 * "inside": narrow plots keep the names inside the plot, right-aligned at the line end, on the side towards the
 * middle so they never sit on the plot edge.
 */
export type EndLabelPlacement = "margin" | "inside";

type Placed = EndLabelSpec & Readonly<{ px: number; py: number }>;
type EndLabelsProps = Readonly<{ labels: readonly EndLabelSpec[]; placement: EndLabelPlacement }>;

function EndLabel({
  label,
  y,
  placement,
}: {
  label: Placed;
  y: number;
  placement: EndLabelPlacement;
}) {
  const inside = placement === "inside";
  const showLeader = !inside && Math.abs(y - label.py) >= LEADER_MIN_SHIFT;
  return (
    <g>
      {showLeader ? (
        <line
          x1={label.px + DOT_CLEARANCE}
          y1={label.py}
          x2={label.px + END_LABEL_GAP - 2}
          y2={y}
          stroke={VIZ.axis}
        />
      ) : null}
      <text
        x={inside ? label.px : label.px + END_LABEL_GAP}
        y={y + BASELINE_SHIFT}
        textAnchor={inside ? "end" : "start"}
        fill="var(--foreground)"
        fontSize={END_LABEL_FONT_PX}
        stroke={VIZ.surface}
        strokeWidth={3}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        {label.text}
      </text>
    </g>
  );
}

/**
 * Direct labels at line ends (UI §7.2, §7.3), in ink with a surface halo, spread so none overprints; rendered inside
 * a Recharts chart, whose axis scales place them on the exact pixels of their points.
 */
export function EndLabels({ labels, placement }: EndLabelsProps) {
  const xScale = useXAxisScale();
  const yScale = useYAxisScale();
  const plot = usePlotArea();
  if (!xScale || !yScale || !plot) return null;
  const placed = labels.flatMap((label): Placed[] => {
    const px = xScale(label.x);
    const py = yScale(label.value);
    return px === undefined || py === undefined ? [] : [{ ...label, px, py }];
  });
  const middle = plot.y + plot.height / 2;
  const inset = placement === "inside" ? INSIDE_OFFSET : 0;
  const anchor = (label: Placed): number =>
    placement === "margin"
      ? label.py
      : label.py + (label.py < middle ? INSIDE_OFFSET : -INSIDE_OFFSET);
  const slots = spreadWithin(
    placed.map((label) => ({ key: label.key, y: anchor(label) })),
    LINE_PX,
    plot.y + inset,
    plot.y + plot.height - inset,
  );
  return (
    <g className="pws-end-labels">
      {placed.map((label) => (
        <EndLabel
          key={label.key}
          label={label}
          y={slots[label.key] ?? label.py}
          placement={placement}
        />
      ))}
    </g>
  );
}
