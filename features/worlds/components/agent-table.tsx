"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState } from "react";

import { NativeSelect } from "@/components/shared/native-select";
import { TableExport } from "@/components/shared/table-export";
import { cn } from "@/lib/utils";
import { formatCount } from "@/lib/utils/format";

import type { AgentSummaryDto } from "../contract-stub";
import { selectAgents, type AgentSort, type AgentSortKey } from "../view-models";
import { AgentRow, type SegmentLookup } from "./agent-row";
import { PersonaDrawer } from "./persona-drawer";

const VIRTUALIZE_ABOVE = 100;
const ROW_PX = 40;
const OVERSCAN = 8;

const COLUMNS: readonly Readonly<{ label: string; key: AgentSortKey | null; hide?: boolean }>[] = [
  { label: "Agent", key: "name" },
  { label: "Segment", key: null },
  { label: "Age", key: "age", hide: true },
  { label: "Region", key: null, hide: true },
  { label: "Influence", key: "influence", hide: true },
  { label: "Activity", key: null, hide: true },
  { label: "Stance", key: "sentiment" },
  { label: "Price sensitivity", key: null, hide: true },
];

type TableProps = Readonly<{
  agents: readonly AgentSummaryDto[];
  segments: SegmentLookup;
  interviewGroupId: string | null;
}>;

function csvRows(agents: readonly AgentSummaryDto[], segments: SegmentLookup) {
  return agents.map((a) => ({
    name: a.name,
    handle: a.handle,
    segment: segments.get(a.segmentId ?? "")?.name ?? "",
    age: a.attributes.age,
    region: a.attributes.region,
    influence: a.influenceTier,
    activity: a.activityTier,
    sentiment: a.baseline.sentiment,
    intent: a.baseline.intent,
  }));
}
const CSV_COLUMNS = ["name", "handle", "segment", "age", "region", "influence", "activity", "sentiment", "intent"].map(
  (key) => ({ key, label: key[0]?.toUpperCase() + key.slice(1) }),
);

/** Every agent of the world: filter, search, sort, keyboard rows, virtualized above 100 rows (PD-09, PD-29). */
export function AgentTable({ agents, segments, interviewGroupId }: TableProps) {
  const [query, setQuery] = useState("");
  const [selectedSegments, setSelectedSegments] = useState<ReadonlySet<string>>(new Set());
  const [influence, setInfluence] = useState<string | null>(null);
  const [sort, setSort] = useState<AgentSort | null>(null);
  const [open, setOpen] = useState<AgentSummaryDto | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rows = useMemo(
    () => selectAgents(agents, { query, segments: selectedSegments, influence, sort }),
    [agents, query, selectedSegments, influence, sort],
  );
  const virtual = rows.length > VIRTUALIZE_ABOVE;
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual: the compiler skips this component, which is fine
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_PX,
    overscan: OVERSCAN,
    enabled: virtual,
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
      if (event.key === "/" && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggleSegment = (id: string) =>
    setSelectedSegments((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const cycleSort = (key: AgentSortKey) =>
    setSort((current) => {
      if (current?.key !== key) return { key, direction: "ascending" };
      return current.direction === "ascending" ? { key, direction: "descending" } : null;
    });
  const move = (index: number, direction: 1 | -1) => {
    const target = Math.min(rows.length - 1, Math.max(0, index + direction));
    if (virtual) virtualizer.scrollToIndex(target);
    requestAnimationFrame(() =>
      scrollRef.current?.querySelector<HTMLElement>(`tr[data-index="${target}"]`)?.focus(),
    );
  };
  const items = virtual ? virtualizer.getVirtualItems() : rows.map((_, index) => ({ index, start: 0, end: 0 }));
  const padTop = virtual ? (items[0]?.start ?? 0) : 0;
  const padBottom = virtual ? virtualizer.getTotalSize() - (items.at(-1)?.end ?? 0) : 0;
  const clear = () => {
    setQuery("");
    setSelectedSegments(new Set());
    setInfluence(null);
  };

  return (
    <section aria-labelledby="agents-heading" className="flex flex-col gap-3">
      <h3 id="agents-heading" className="kicker">
        Agents · {formatCount(rows.length)} of {formatCount(agents.length)}
      </h3>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Search agents
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder="Name or @handle ( / )"
            onChange={(event) => setQuery(event.target.value)}
            className="h-10 w-56 rounded-md border border-input bg-card px-3 text-base font-normal md:text-md pointer-coarse:h-11"
          />
        </label>
        <NativeSelect label="Influence" value={influence ?? ""} onChange={(e) => setInfluence(e.target.value || null)}>
          <option value="">All tiers</option>
          <option value="nano">Nano</option>
          <option value="micro">Micro</option>
          <option value="macro">Macro</option>
        </NativeSelect>
        <div role="group" aria-label="Filter by segment" className="flex flex-wrap gap-1.5">
          {[...segments].map(([id, segment]) => (
            <button
              key={id}
              type="button"
              aria-pressed={selectedSegments.has(id)}
              onClick={() => toggleSegment(id)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border px-3 text-sm aria-pressed:border-foreground aria-pressed:bg-secondary pointer-coarse:min-h-11"
            >
              {segment.name}
            </button>
          ))}
        </div>
        <div className="ml-auto">
          <TableExport filename="agents.csv" columns={CSV_COLUMNS} rows={csvRows(rows, segments)} />
        </div>
      </div>
      <div ref={scrollRef} tabIndex={-1} className="relative max-h-[70dvh] overflow-auto rounded-md border border-border">
        <table aria-label="Agents" className="w-full text-left text-md">
          <thead className="sticky top-0 z-10 bg-muted text-sm">
            <tr>
              {COLUMNS.map((column) => (
                <th
                  key={column.label}
                  scope="col"
                  aria-sort={sort && sort.key === column.key ? sort.direction : undefined}
                  className={cn("px-3 py-2 font-semibold", column.hide && "hidden md:table-cell")}
                >
                  {column.key ? (
                    <button type="button" onClick={() => cycleSort(column.key!)} className="min-h-6 pointer-coarse:min-h-11">
                      {column.label}
                      {sort && sort.key === column.key ? <span aria-hidden> {sort.direction === "ascending" ? "▲" : "▼"}</span> : null}
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {padTop > 0 ? <tr aria-hidden style={{ height: padTop }} /> : null}
            {items.map((item) => {
              const agent = rows[item.index];
              if (!agent) return null;
              return (
                <AgentRow
                  key={agent.id}
                  agent={agent}
                  segments={segments}
                  selected={open?.id === agent.id}
                  index={item.index}
                  tabbable={item.index === Math.min(activeIndex, rows.length - 1)}
                  onActivate={setActiveIndex}
                  measureRef={virtual ? virtualizer.measureElement : undefined}
                  onOpen={setOpen}
                  onMove={(direction) => move(item.index, direction)}
                />
              );
            })}
            {padBottom > 0 ? <tr aria-hidden style={{ height: padBottom }} /> : null}
          </tbody>
        </table>
        {rows.length === 0 ? (
          <div className="flex flex-col items-start gap-2 p-5">
            <p>No agents match these filters.</p>
            <button type="button" onClick={clear} className="text-sm underline underline-offset-4">
              Clear filters
            </button>
          </div>
        ) : null}
      </div>
      <PersonaDrawer agent={open} segments={segments} interviewGroupId={interviewGroupId} onClose={() => setOpen(null)} />
    </section>
  );
}
