"use client";

import { useRef, type KeyboardEvent, type PointerEvent } from "react";

import { SegmentChip } from "@/components/shared/segment-chip";
import { useElementWidth } from "@/components/shared/use-element-width";
import { cn } from "@/lib/utils";

import { segmentColor } from "./palette";
import { boundaryValueText, MIN_SHARE, moveBoundary, pixelsToPercent } from "./segment-shares";

export type EditableSegment = Readonly<{ key: string; name: string; share: number; slot: number }>;

type EditorProps = Readonly<{
  segments: readonly EditableSegment[];
  onChange: (shares: number[]) => void;
  label: string;
}>;

const PERCENT = 100;
const STEP = 1;
const BIG_STEP = 5;
const KEY_DELTAS: Readonly<Record<string, number>> = {
  ArrowLeft: -STEP,
  ArrowDown: -STEP,
  ArrowRight: STEP,
  ArrowUp: STEP,
};

type HandleProps = Readonly<{
  index: number;
  segments: readonly EditableSegment[];
  left: number;
  width: number;
  onMove: (boundary: number, delta: number) => void;
}>;

/** One boundary: a 16 px slider hit area with a 2 px ink rule; ←/→ ±1, Shift ±5 (UI §9.3); drag with capture. */
function BoundaryHandle({ index, segments, left, width, onMove }: HandleProps) {
  const carry = useRef(0);
  const a = segments[index];
  const b = segments[index + 1];
  if (!a || !b) return null;
  const onKeyDown = (event: KeyboardEvent) => {
    const delta = KEY_DELTAS[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    onMove(index, event.shiftKey ? delta * BIG_STEP : delta);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    carry.current += pixelsToPercent(event.movementX, width);
    const whole = Math.trunc(carry.current);
    if (whole === 0) return;
    carry.current -= whole;
    onMove(index, whole);
  };
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={`Boundary between ${a.name} and ${b.name}`}
      aria-valuemin={MIN_SHARE}
      aria-valuemax={PERCENT - MIN_SHARE}
      aria-valuenow={left}
      aria-valuetext={boundaryValueText(a, b)}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={onPointerMove}
      onPointerUp={() => (carry.current = 0)}
      className="group absolute inset-y-[-6px] z-10 flex w-4 -translate-x-1/2 cursor-ew-resize touch-none justify-center rounded-sm pointer-coarse:w-11"
      style={{ left: `${left}%` }}
    >
      <span
        aria-hidden
        className="h-full w-0.5 rounded-full bg-foreground transition-transform duration-(--dur-2) group-hover:scale-x-150 group-focus-visible:scale-x-150"
      />
    </div>
  );
}

/**
 * UI §5.3 editable SegmentBar: the shares as one 100% bar with a slider on each boundary; the total stays 100 and
 * no segment drops under 3%. The legend row under the bar names every slice (PD-25) and reads the live total.
 */
export function SegmentBarEditor({ segments, onChange, label }: EditorProps) {
  const [sizeRef, width] = useElementWidth<HTMLDivElement>();
  const shares = segments.map((segment) => segment.share);
  const total = shares.reduce((sum, share) => sum + share, 0);
  const cumulative = shares.map((_, i) => shares.slice(0, i + 1).reduce((sum, s) => sum + s, 0));
  const move = (boundary: number, delta: number) => onChange(moveBoundary(shares, boundary, delta));
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-3">
      <div ref={sizeRef} className="relative flex h-7 w-full gap-0.5">
        {segments.map((segment) => (
          <span
            key={segment.key}
            aria-hidden
            className="min-w-1 basis-0 first:rounded-l-md last:rounded-r-md"
            style={{ flexGrow: segment.share, backgroundColor: segmentColor(segment.slot) }}
          />
        ))}
        {cumulative.slice(0, -1).map((left, index) => (
          <BoundaryHandle
            key={segments[index]?.key ?? index}
            index={index}
            segments={segments}
            left={left}
            width={width}
            onMove={move}
          />
        ))}
      </div>
      <Legend segments={segments} total={total} />
    </div>
  );
}

/** PD-25: names and shares under the bar, never inside slices; the total turns warning-ink off 100%. */
function Legend({
  segments,
  total,
}: Readonly<{ segments: readonly EditableSegment[]; total: number }>) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {segments.map((segment) => (
          <li key={segment.key}>
            <SegmentChip
              name={segment.name}
              slot={segment.slot}
              share={segment.share / PERCENT}
              shape="rect"
            />
          </li>
        ))}
      </ul>
      <p
        className={cn(
          "readout text-sm",
          total === PERCENT ? "text-muted-foreground" : "text-warning-ink",
        )}
      >
        Total {total}%
      </p>
    </div>
  );
}
