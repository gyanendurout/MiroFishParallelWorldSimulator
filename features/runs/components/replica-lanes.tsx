import { StatusPill } from "@/components/shared/status-pill";
import { cn } from "@/lib/utils";

import type { ReplicaLane } from "../view-models";

const CELL = {
  done: "bg-world",
  current: "bg-world-glow motion-safe:animate-breathe",
  upcoming: "bg-muted",
} as const;
const CELL_WORD = { done: "done", current: "in progress", upcoming: "upcoming" } as const;

/** UI §11.3: one lane per replica, a cell per round (2 px gaps), status words at the lane end. */
export function ReplicaLanes({ lanes }: { readonly lanes: readonly ReplicaLane[] }) {
  return (
    <ul className="flex flex-col gap-1.5" aria-label="Replicas">
      {lanes.map((lane) => {
        const done = lane.cells.filter((cell) => cell === "done").length;
        return (
          <li key={lane.id} className="grid grid-cols-[5.5rem_1fr] items-center gap-3 md:grid-cols-[6rem_1fr_14rem]">
            <span className="readout text-sm">{lane.label}</span>
            <span role="img" aria-label={`${done} of ${lane.cells.length} rounds ${CELL_WORD.done}`} className="flex h-3 gap-0.5">
              {lane.cells.map((cell, i) => (
                <span key={i} className={cn("flex-1 rounded-[2px] transition-colors duration-(--dur-4)", CELL[cell])} />
              ))}
            </span>
            <span className="col-span-2 flex items-center gap-2 md:col-span-1">
              <StatusPill status={lane.pill} />
              <span className="readout text-sm text-ink-2">{lane.endText}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
