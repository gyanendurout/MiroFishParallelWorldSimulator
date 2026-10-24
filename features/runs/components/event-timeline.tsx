"use client";

import { cn } from "@/lib/utils";
import { formatSimLabel } from "@/lib/utils/format";

import type { RunEventDto } from "../contract-stub";
import { xForRound, type RoundSlot } from "../view-models";

type EventTimelineProps = Readonly<{
  timeline: readonly RoundSlot[];
  events: readonly RunEventDto[];
  frontier: number;
  activeEventId: string | null;
  onSelectEvent: (event: RunEventDto | null) => void;
}>;

const percentOf = (minute: number, start: number, end: number): number => (end === start ? 0 : ((minute - start) / (end - start)) * 100);
const MINUTES_PER_DAY = 1440;

/** The schedule as an axis: ◇ scheduled (muted) and ◆ fired (signal) markers, a playhead at the frontier; a fired marker filters the stream. */
export function EventTimeline({ timeline, events, frontier, activeEventId, onSelectEvent }: EventTimelineProps) {
  const start = timeline[0]?.startMinute ?? 0;
  const end = timeline.at(-1)?.endMinute ?? 0;
  const days = Array.from({ length: Math.max(0, Math.ceil((end - 1) / MINUTES_PER_DAY) - Math.floor(start / MINUTES_PER_DAY)) }, (_, i) => Math.floor(start / MINUTES_PER_DAY) + i + 1);
  const playhead = frontier > 0 ? percentOf(xForRound(frontier, timeline), start, end) : null;
  return (
    <section aria-label="Event timeline" className="flex flex-col gap-3 rounded-lg border border-border bg-card/95 p-4">
      <h2 className="kicker">Event timeline</h2>
      <div className="relative mx-3 h-24">
        <div aria-hidden className="absolute inset-x-0 top-10 h-px bg-border-strong" />
        {days.map((day) => (
          <span key={day} aria-hidden className="readout absolute top-[3.1rem] -translate-x-1/2 text-xs text-muted-foreground" style={{ left: `${percentOf(Math.max(start, (day - 1) * MINUTES_PER_DAY), start, end)}%` }}>
            Day {day}
          </span>
        ))}
        {playhead !== null ? <span aria-hidden className="absolute top-7 h-7 w-0.5 rounded bg-world-glow" style={{ left: `${playhead}%` }} /> : null}
        {events.map((event, index) => {
          const fired = event.round <= frontier;
          const active = activeEventId === event.id;
          return (
            <span key={event.id} className="absolute top-0 -translate-x-1/2" style={{ left: `${percentOf(event.simMinute, start, end)}%` }}>
              <button
                type="button"
                disabled={!fired}
                aria-pressed={fired ? active : undefined}
                aria-label={`${event.title}, ${formatSimLabel(event.simMinute)}, ${fired ? "fired: show reactions" : "scheduled"}`}
                onClick={() => onSelectEvent(active ? null : event)}
                className={cn("flex min-h-8 min-w-8 items-center justify-center rounded-full text-lg transition-colors duration-(--dur-2) disabled:cursor-default", fired ? "text-signal-ink hover:bg-accent" : "text-muted-foreground", active && "bg-signal-wash")}
              >
                <span aria-hidden>{fired ? "◆" : "◇"}</span>
              </button>
              <span className={cn("absolute left-1/2 -translate-x-1/2 text-xs whitespace-nowrap", index % 2 === 0 ? "top-8" : "top-[5.2rem]", fired ? "text-foreground" : "text-muted-foreground")}>{event.title}</span>
            </span>
          );
        })}
      </div>
    </section>
  );
}
