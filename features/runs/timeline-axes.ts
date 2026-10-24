import { formatRoundTooltip, formatSimLabel } from "@/lib/utils/format";

import type { AggregateLike, RoundSlot, SegmentRef } from "./view-models";

/** The round whose end is at `x` (charts put a dot at every round end), or null. */
export function roundEndingAt(x: number, timeline: readonly RoundSlot[]): RoundSlot | null {
  return timeline.find((slot) => slot.endMinute === x) ?? null;
}

/** Tooltip/table label for an x position: "R09 · Day 3 · afternoon (17:00–01:00)" at round ends, else the clock. */
export function labelForX(x: number, timeline: readonly RoundSlot[]): string {
  const slot = roundEndingAt(x, timeline);
  return slot ? formatRoundTooltip(slot.round, slot.startMinute, slot.hours) : formatSimLabel(x);
}

export function xDomainOf(timeline: readonly RoundSlot[]): readonly [number, number] {
  return [timeline[0]?.startMinute ?? 0, timeline.at(-1)?.endMinute ?? 0];
}

/** Finding title for the awareness figure: the segment that gained most since Day 1, else the metric name. */
export function awarenessTitle(aggregate: AggregateLike | null, segments: readonly SegmentRef[]): string {
  const gains = segments.flatMap((segment) => {
    const rows = (aggregate?.bySegment?.[segment.id] ?? []).filter((row) => typeof row.metrics.awarenessRate?.median === "number");
    const first = rows[0]?.metrics.awarenessRate?.median;
    const last = rows.at(-1)?.metrics.awarenessRate?.median;
    return rows.length >= 2 && typeof first === "number" && typeof last === "number" ? [{ name: segment.name, gain: last - first }] : [];
  });
  const best = gains.toSorted((a, b) => b.gain - a.gain)[0];
  return best ? `Awareness rose fastest among ${best.name.toLowerCase()}` : "Awareness by segment";
}
