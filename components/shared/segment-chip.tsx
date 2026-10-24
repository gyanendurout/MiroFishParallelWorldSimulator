import { segmentColor } from "@/components/charts/palette";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/utils/format";

type SegmentChipProps = Readonly<{
  name: string;
  slot: number;
  share?: number;
  shape?: "rect" | "circle";
  className?: string;
}>;

/** UI §5.8: 8 px swatch (rect next to bars, circle next to agents) + name (+ share) in ink; text never wears the data colour. */
export function SegmentChip({ name, slot, share, shape = "circle", className }: SegmentChipProps) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm text-foreground", className)}>
      <span
        aria-hidden
        className={cn("size-2 shrink-0", shape === "circle" ? "rounded-full" : "rounded-[1px]")}
        style={{ backgroundColor: segmentColor(slot) }}
      />
      {name}
      {share === undefined ? null : (
        <span className="readout text-muted-foreground">{formatPercent(share)}</span>
      )}
    </span>
  );
}
