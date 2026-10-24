"use client";

import { SegmentChip } from "@/components/shared/segment-chip";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { formatCount, formatPercent } from "@/lib/utils/format";

import { segmentColor } from "./palette";

const PERCENT = 100;

export type SegmentSlice = Readonly<{
  id: string;
  name: string;
  share: number;
  agents?: number;
  description?: string;
  slot: number;
}>;
type SegmentBarProps = Readonly<{
  segments: readonly SegmentSlice[];
  compact?: boolean;
  selected?: ReadonlySet<string>;
  onToggle?: (id: string) => void;
  label?: string;
}>;

/** "Club players, 34 percent, 20 agents" (UI §5.3). */
function sliceLabel(slice: SegmentSlice): string {
  const agents = slice.agents === undefined ? "" : `, ${formatCount(slice.agents)} agents`;
  return `${slice.name}, ${Math.round(slice.share * PERCENT)} percent${agents}`;
}

type SliceProps = Readonly<{
  slice: SegmentSlice;
  pressed?: boolean;
  onToggle?: (id: string) => void;
}>;

function Slice({ slice, pressed, onToggle }: SliceProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-pressed={onToggle ? Boolean(pressed) : undefined}
            aria-label={sliceLabel(slice)}
            onClick={() => onToggle?.(slice.id)}
          />
        }
        className="min-w-1 basis-0 cursor-pointer transition-transform duration-(--dur-2) first:rounded-l-md last:rounded-r-md hover:-translate-y-px aria-pressed:outline-2 aria-pressed:outline-offset-1 aria-pressed:outline-foreground"
        style={{ flexGrow: slice.share, backgroundColor: segmentColor(slice.slot) }}
      />
      <TooltipContent>
        <div>
          <p className="font-semibold">{slice.name}</p>
          <p className="readout text-xs">
            {formatPercent(slice.share)}
            {slice.agents === undefined ? "" : ` · ${formatCount(slice.agents)} agents`}
          </p>
          {slice.description ? <p className="text-xs">{slice.description}</p> : null}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * UI §5.3: 100% stacked bar in slot order (28 px; 10 px compact), 2 px surface gaps, 4 px radius on the outer ends;
 * each slice is a button with a spoken label and a tooltip. Names sit in the legend row below (PD-25).
 */
export function SegmentBar({
  segments,
  compact = false,
  selected,
  onToggle,
  label = "Segments",
}: SegmentBarProps) {
  return (
    <div className="flex flex-col gap-2">
      <div
        role="group"
        aria-label={label}
        className={cn("flex w-full gap-0.5", compact ? "h-2.5" : "h-7")}
      >
        {segments.map((slice) => (
          <Slice
            key={slice.id}
            slice={slice}
            pressed={selected?.has(slice.id)}
            onToggle={onToggle}
          />
        ))}
      </div>
      {compact ? null : (
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {segments.map((slice) => (
            <li key={slice.id}>
              <SegmentChip name={slice.name} slot={slice.slot} share={slice.share} shape="rect" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
