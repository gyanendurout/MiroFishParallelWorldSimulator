import { TriangleAlertIcon } from "lucide-react";

import { cn } from "@/lib/utils";

import { Sparkline } from "./sparkline";

type Delta = Readonly<{ text: string; tone: "positive" | "negative" | "neutral" }>;
type MetricTileProps = Readonly<{
  label: string;
  value: string | null;
  band?: string | null;
  delta?: Delta | null;
  spark?: readonly (number | null)[];
  base: string;
  href?: string;
  emptyText?: string;
  error?: boolean;
}>;

/** Polarity colours only when a direction means good or bad; ink otherwise (UI §5.4). */
const DELTA_TONE: Record<Delta["tone"], string> = {
  positive: "text-positive-ink",
  negative: "text-negative-ink",
  neutral: "text-foreground",
};
const TILE =
  "flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card px-4 pt-3 pb-4 transition-[box-shadow,border-color] duration-(--dur-2)";

function TileBody(props: MetricTileProps) {
  const { label, value, band, delta, spark, base, emptyText = "Starts after Day 1" } = props;
  return (
    <>
      <span className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
        {label}
        {props.error ? (
          <>
            <TriangleAlertIcon aria-hidden className="size-3.5 text-warning-ink" />
            <span className="sr-only">Latest value could not be loaded</span>
          </>
        ) : null}
      </span>
      <span className="flex flex-wrap items-baseline gap-x-2">
        {/* keyed so a new value crossfades in (--dur-fade survives reduced motion) */}
        <span
          key={value ?? "empty"}
          className="animate-in text-stat font-semibold duration-(--dur-fade) fade-in"
        >
          {value ?? "—"}
        </span>
        {band ? <span className="readout text-sm text-ink-2">({band})</span> : null}
      </span>
      <span className="flex items-center justify-between gap-2">
        {delta ? (
          <span className={cn("readout text-sm", DELTA_TONE[delta.tone])}>{delta.text}</span>
        ) : (
          <span />
        )}
        {spark?.length ? <Sparkline values={spark} /> : null}
      </span>
      <span className="readout text-xs text-muted-foreground">
        {value === null && !props.error ? emptyText : base}
      </span>
    </>
  );
}

/** Label · value (proportional figures) · band · signed delta · sparkline · base. With href it scrolls to its chart. */
export function MetricTile(props: MetricTileProps) {
  if (!props.href) {
    return (
      <div className={TILE}>
        <TileBody {...props} />
      </div>
    );
  }
  return (
    <a href={props.href} className={cn(TILE, "hover:border-border-strong hover:shadow-lift")}>
      <TileBody {...props} />
    </a>
  );
}
