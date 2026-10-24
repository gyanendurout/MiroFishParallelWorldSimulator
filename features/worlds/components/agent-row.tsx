import { AgentAvatar } from "@/components/shared/agent-avatar";
import { SegmentChip } from "@/components/shared/segment-chip";
import { cn } from "@/lib/utils";
import { formatPercent, formatSentiment } from "@/lib/utils/format";

import type { AgentSummaryDto } from "../contract-stub";

export type SegmentLookup = ReadonlyMap<string, Readonly<{ name: string; slot: number }>>;

const TIER_GLYPH: Readonly<Record<string, string>> = { nano: "·", micro: "··", macro: "···" };
const DOTS = [1, 2, 3, 4, 5] as const;

function PriceDots({ value }: Readonly<{ value: number }>) {
  return (
    <span role="img" aria-label={`Price sensitivity ${value} of 5`} className="flex gap-0.5">
      {DOTS.map((dot) => (
        <span key={dot} className={cn("size-1.5 rounded-full", dot <= value ? "bg-foreground" : "bg-border-strong")} />
      ))}
    </span>
  );
}

type RowProps = Readonly<{
  agent: AgentSummaryDto;
  segments: SegmentLookup;
  selected: boolean;
  onOpen: (agent: AgentSummaryDto) => void;
  onMove: (direction: 1 | -1) => void;
  measureRef?: (node: HTMLTableRowElement | null) => void;
  index: number;
  /** Roving tabindex: only the active row is a tab stop (PD-29). */
  tabbable: boolean;
  onActivate: (index: number) => void;
}>;

/** One agent row (40 px; 48 px on coarse pointers). Focusable: ↑/↓ move, Enter opens the persona drawer (PD-29). */
export function AgentRow({ agent, segments, selected, onOpen, onMove, measureRef, index, tabbable, onActivate }: RowProps) {
  const segment = agent.segmentId ? segments.get(agent.segmentId) : undefined;
  return (
    <tr
      ref={measureRef}
      data-index={index}
      tabIndex={tabbable ? 0 : -1}
      aria-current={selected ? "true" : undefined}
      onFocus={() => onActivate(index)}
      onClick={() => onOpen(agent)}
      onKeyDown={(event) => {
        if (event.key === "Enter") onOpen(agent);
        else if (event.key === "ArrowDown") onMove(1);
        else if (event.key === "ArrowUp") onMove(-1);
        else return;
        event.preventDefault();
      }}
      className={cn(
        "h-10 cursor-pointer border-t border-border hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring pointer-coarse:h-12",
        selected && "bg-signal-wash shadow-[inset_3px_0_0_var(--primary)]",
      )}
    >
      <td className="px-3">
        <span className="flex items-center gap-2">
          <AgentAvatar name={agent.name} slot={segment?.slot ?? null} size={28} />
          <span className="font-medium">{agent.name}</span>
          <span className="readout hidden text-xs text-muted-foreground sm:inline">@{agent.handle}</span>
        </span>
      </td>
      <td className="px-3">{segment ? <SegmentChip name={segment.name} slot={segment.slot} /> : "—"}</td>
      <td className="readout hidden px-3 md:table-cell">{agent.attributes.age}</td>
      <td className="hidden px-3 md:table-cell">{agent.attributes.region}</td>
      <td className="hidden px-3 md:table-cell">
        <span aria-hidden>{TIER_GLYPH[agent.influenceTier]}</span>
        <span className="sr-only">{agent.influenceTier}</span>
      </td>
      <td className="hidden px-3 capitalize md:table-cell">{agent.activityTier}</td>
      <td className="readout px-3 text-sm">
        {formatSentiment(agent.baseline.sentiment)} · {formatPercent(agent.baseline.intent)}
      </td>
      <td className="hidden px-3 md:table-cell">
        <PriceDots value={agent.attributes.priceSensitivity} />
      </td>
    </tr>
  );
}
