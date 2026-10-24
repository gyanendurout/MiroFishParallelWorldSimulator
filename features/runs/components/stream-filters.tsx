"use client";

import { SENTIMENT_BINS, SENTIMENT_RANGES } from "@/components/charts/distribution-chart";
import { VIZ, segmentColor } from "@/components/charts/palette";
import { NativeSelect } from "@/components/shared/native-select";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import type { RunSegmentRef } from "../contract-stub";
import { hasActiveFilters, NO_FILTERS, type StreamFilters } from "../feed-model";

type StreamFiltersProps = Readonly<{
  filters: StreamFilters;
  segments: readonly RunSegmentRef[];
  totalRounds: number;
  onChange: (filters: StreamFilters) => void;
}>;

const toggled = <T,>(set: ReadonlySet<T>, value: T): Set<T> => {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
};

const chip = "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors duration-(--dur-2) pointer-coarse:min-h-11";

/** UI §5.4 stream filters (AND): segment chips, round range, sentiment bins, Event reactions only. */
export function StreamFilterBar({ filters, segments, totalRounds, onChange }: StreamFiltersProps) {
  const [from, to] = filters.rounds ?? [1, totalRounds];
  const setRange = (low: number, high: number) =>
    onChange({ ...filters, rounds: low === 1 && high === totalRounds ? null : [Math.min(low, high), Math.max(low, high)] });
  const options = Array.from({ length: totalRounds }, (_, i) => i + 1);
  return (
    <div className="flex flex-col gap-3" role="group" aria-label="Stream filters">
      <div className="flex flex-wrap gap-2">
        {segments.map((segment) => {
          const on = filters.segments.has(segment.id);
          return (
            <button
              key={segment.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange({ ...filters, segments: toggled(filters.segments, segment.id) })}
              className={cn(chip, on ? "border-foreground bg-card font-semibold" : "border-border text-ink-2 hover:bg-accent")}
            >
              <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: segmentColor(segment.colorSlot) }} />
              {segment.name}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <NativeSelect label="From round" value={from} onChange={(event) => setRange(Number(event.target.value), to)}>
          {options.map((round) => (
            <option key={round} value={round}>{`R${String(round).padStart(2, "0")}`}</option>
          ))}
        </NativeSelect>
        <NativeSelect label="To round" value={to} onChange={(event) => setRange(from, Number(event.target.value))}>
          {options.map((round) => (
            <option key={round} value={round}>{`R${String(round).padStart(2, "0")}`}</option>
          ))}
        </NativeSelect>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <Switch size="sm" checked={filters.eventsOnly} onCheckedChange={(on) => onChange({ ...filters, eventsOnly: on })} aria-label="Event reactions only" />
          Event reactions only
        </label>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Sentiment">
        {SENTIMENT_BINS.map((label, bin) => {
          const on = filters.bins.has(bin);
          return (
            <button
              key={label}
              type="button"
              aria-pressed={on}
              onClick={() => onChange({ ...filters, bins: toggled(filters.bins, bin) })}
              className={cn(chip, "text-xs", on ? "border-foreground bg-card font-semibold" : "border-border text-ink-2 hover:bg-accent")}
            >
              <span aria-hidden className="size-2 rounded-[1px]" style={{ backgroundColor: VIZ.sentiment[bin] ?? VIZ.other }} />
              {label}
              <span className="readout text-muted-foreground">{SENTIMENT_RANGES[bin]}</span>
            </button>
          );
        })}
        {hasActiveFilters(filters) ? (
          <Button size="sm" variant="ghost" onClick={() => onChange(NO_FILTERS)}>
            Clear filters
          </Button>
        ) : null}
      </div>
    </div>
  );
}
