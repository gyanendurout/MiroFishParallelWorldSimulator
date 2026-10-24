"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { AgentAvatar } from "@/components/shared/agent-avatar";
import { NativeSelect } from "@/components/shared/native-select";
import { SegmentChip } from "@/components/shared/segment-chip";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatSentiment } from "@/lib/utils/format";

import { pickAgents, type PickerFilters } from "../chat-model";
import type { PickerAgentDto, SegmentInfoDto } from "../contract-stub";

const VIRTUALIZE_ABOVE = 100;
const ROW_HEIGHT = 60;
const OVERSCAN = 8;
const TIER_GLYPH: Readonly<Record<PickerAgentDto["influenceTier"], string>> = { nano: "·", micro: "··", macro: "···" };
const SORTS: readonly Readonly<{ value: PickerFilters["sort"]; label: string }>[] = [
  { value: "name", label: "Name" },
  { value: "stance-asc", label: "Most negative first" },
  { value: "stance-desc", label: "Most positive first" },
];

type AgentPickerProps = Readonly<{
  agents: readonly PickerAgentDto[];
  segments: readonly SegmentInfoDto[];
  selectedId: string | null;
  onSelect: (agentId: string) => void;
  className?: string;
}>;

type RowProps = Readonly<{
  agent: PickerAgentDto;
  segment: SegmentInfoDto | undefined;
  selected: boolean;
  active: boolean;
  index: number;
  onSelect: (agentId: string) => void;
  style?: React.CSSProperties;
}>;

function AgentOption({ agent, segment, selected, active, index, onSelect, style }: RowProps) {
  return (
    <li
      role="option"
      aria-selected={selected}
      tabIndex={active ? 0 : -1}
      data-index={index}
      style={style}
      onClick={() => onSelect(agent.id)}
      className={cn(
        "flex cursor-pointer items-center gap-3 border-b border-border px-3 py-2 outline-offset-[-2px] transition-colors duration-(--dur-2) hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring",
        selected && "border-l-2 border-l-world bg-accent",
      )}
    >
      <AgentAvatar name={agent.name} slot={segment?.slot ?? null} size={32} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold">{agent.name}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-sm">
          {segment ? <SegmentChip name={segment.name} slot={segment.slot} /> : null}
          <span aria-hidden className="text-muted-foreground">{TIER_GLYPH[agent.influenceTier]}</span>
          <span className="sr-only">{agent.influenceTier} influence</span>
        </span>
      </span>
      <span className="readout shrink-0 text-xs text-muted-foreground">
        Baseline {formatSentiment(agent.baseline.sentiment)}
      </span>
    </li>
  );
}

/** FR-INT-01 / UI §6.6: search, one segment chip, sort by baseline stance, a listbox with roving focus. */
export function AgentPicker({ agents, segments, selectedId, onSelect, className }: AgentPickerProps) {
  const [filters, setFilters] = useState<PickerFilters>({ query: "", segment: null, sort: "name" });
  const matches = useMemo(() => pickAgents(agents, filters), [agents, filters]);
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const focusAfterMove = useRef(false);
  const virtualize = matches.length > VIRTUALIZE_ABOVE;
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual: the compiler skips this component, which is fine
  const virtualizer = useVirtualizer({
    count: virtualize ? matches.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
  });
  const segmentById = useMemo(() => new Map(segments.map((segment) => [segment.id, segment])), [segments]);
  const active = Math.min(activeIndex, Math.max(0, matches.length - 1));

  useEffect(() => {
    if (!focusAfterMove.current) return;
    focusAfterMove.current = false;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.focus();
  });

  const move = (next: number) => {
    const clamped = Math.max(0, Math.min(matches.length - 1, next));
    focusAfterMove.current = true;
    setActiveIndex(clamped);
    if (virtualize) virtualizer.scrollToIndex(clamped);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key === "ArrowDown") move(active + 1);
    else if (event.key === "ArrowUp") move(active - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(matches.length - 1);
    else if (event.key === "Enter" || event.key === " ") {
      const agent = matches[active];
      if (agent) onSelect(agent.id);
    } else return;
    event.preventDefault();
  };
  const update = (patch: Partial<PickerFilters>) => {
    setFilters((current) => ({ ...current, ...patch }));
    setActiveIndex(0);
  };
  const row = (index: number, style?: React.CSSProperties) => {
    const agent = matches[index];
    if (!agent) return null;
    return (
      <AgentOption
        key={agent.id}
        agent={agent}
        segment={agent.segmentId ? segmentById.get(agent.segmentId) : undefined}
        selected={agent.id === selectedId}
        active={index === active}
        index={index}
        onSelect={onSelect}
        style={style}
      />
    );
  };
  return (
    <section aria-label="Agent picker" className={cn("flex min-w-0 flex-col gap-3", className)}>
      <h2 className="readout text-xs tracking-wide text-muted-foreground uppercase">Agents ({agents.length})</h2>
      <Input
        type="search"
        aria-label="Search agents"
        placeholder="Search name or @handle"
        value={filters.query}
        onChange={(event) => update({ query: event.target.value })}
      />
      <div role="group" aria-label="Filter by segment" className="flex flex-wrap gap-1.5">
        {[{ id: null, name: "All", slot: 0 }, ...segments].map((segment) => (
          <button
            key={segment.id ?? "all"}
            type="button"
            aria-pressed={filters.segment === segment.id}
            onClick={() => update({ segment: segment.id })}
            className="inline-flex min-h-8 items-center rounded-full border border-border px-3 text-sm transition-colors duration-(--dur-2) hover:bg-accent aria-pressed:border-foreground aria-pressed:bg-accent aria-pressed:font-semibold pointer-coarse:min-h-11"
          >
            {segment.id === null ? "All" : <SegmentChip name={segment.name} slot={segment.slot} />}
          </button>
        ))}
      </div>
      <NativeSelect
        label="Sort agents"
        value={filters.sort}
        onChange={(event) => update({ sort: event.target.value as PickerFilters["sort"] })}
      >
        {SORTS.map((sort) => (
          <option key={sort.value} value={sort.value}>{sort.label}</option>
        ))}
      </NativeSelect>
      <p role="status" className="readout text-xs text-muted-foreground">
        {matches.length === 0 ? "No agents match." : `${matches.length} shown`}
      </p>
      <div ref={scrollRef} className="max-h-[32rem] overflow-y-auto rounded-md border border-border bg-card">
        <ul
          ref={listRef}
          role="listbox"
          aria-label="Agents"
          onKeyDown={onKeyDown}
          className="relative"
          style={virtualize ? { height: virtualizer.getTotalSize() } : undefined}
        >
          {virtualize
            ? virtualizer.getVirtualItems().map((item) =>
                row(item.index, { position: "absolute", top: 0, left: 0, width: "100%", height: ROW_HEIGHT, transform: `translateY(${item.start}px)` }),
              )
            : matches.map((_, index) => row(index))}
        </ul>
      </div>
    </section>
  );
}
