import { formatSimLabel } from "@/lib/utils/format";

import type { RunEventDto } from "../contract-stub";

/** ◆ fired (round ≤ frontier, signal ink) and ◇ scheduled (muted) world events above the lanes. */
export function EventFlags({ events, frontier }: { readonly events: readonly RunEventDto[]; readonly frontier: number }) {
  if (events.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="World events">
      {events.map((event) => {
        const fired = event.round <= frontier;
        return (
          <li key={event.id} className={fired ? "text-sm text-signal-ink" : "text-sm text-muted-foreground"}>
            <span aria-hidden>{fired ? "◆" : "◇"} </span>
            <span className="sr-only">{fired ? "Fired: " : "Scheduled: "}</span>
            {event.title} <span className="readout text-xs">{formatSimLabel(event.simMinute)}</span>
          </li>
        );
      })}
    </ul>
  );
}
