"use client";

import { useMemo, useRef, useState } from "react";

import { ObservatoryWindow } from "@/components/shared/observatory-window";
import { useMediaQuery } from "@/components/shared/use-media-query";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

import { toGraphData, type EntityFamily } from "../graph-model";
import { entityRows, type EntitySort } from "../list-model";
import type { KnowledgeGraphDto } from "../queries";
import { EntityDetail } from "./entity-detail";
import { EntityGraph } from "./entity-graph";
import type { ColorBy } from "./entity-graph-canvas";
import { EntityList } from "./entity-list";
import { GraphToolbar } from "./graph-toolbar";

type WorkbenchProps = Readonly<{
  graph: KnowledgeGraphDto;
  seedTitles: Readonly<Record<string, string>>;
}>;
type Command = Readonly<{ id: number; kind: "fit" | "in" | "out" }>;

/** Graph (9) + detail (3) at ≥ 1024 px, the table below; below 768 px the list comes first (UI §4.4). */
export function KnowledgeWorkbench({ graph, seedTitles }: WorkbenchProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [colorBy, setColorBy] = useState<ColorBy>("salience");
  const [hidden, setHidden] = useState<ReadonlySet<EntityFamily>>(new Set());
  const [type, setType] = useState<string | null>(null);
  const [sort, setSort] = useState<EntitySort>("salience");
  const [graphOpen, setGraphOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [command, setCommand] = useState<Command | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const wide = useMediaQuery("(min-width: 1024px)");

  const relationCounts = useMemo(() => toGraphData(graph).nodes, [graph]);
  const rows = useMemo(() => entityRows(relationCounts, { type, sort }), [relationCounts, type, sort]);
  const types = useMemo(() => [...new Set(graph.nodes.map((n) => n.type))].toSorted(), [graph.nodes]);
  const selected = graph.nodes.find((n) => n.id === selectedId) ?? null;

  const select = (id: string | null) => {
    setSelectedId(id);
    if (id && !wide) setSheetOpen(true);
  };
  const toggleFamily = (family: EntityFamily) =>
    setHidden((current) => {
      const next = new Set(current);
      if (!next.delete(family)) next.add(family);
      return next;
    });
  const zoom = (kind: Command["kind"]) => setCommand({ id: (command?.id ?? 0) + 1, kind });
  const search = (name: string) => {
    const match = graph.nodes.find((n) => n.name.toLowerCase() === name.trim().toLowerCase());
    if (match) select(match.id);
  };
  const detail = (
    <EntityDetail
      ref={detailRef}
      node={selected}
      nodes={graph.nodes}
      links={graph.links}
      facts={graph.facts}
      seedTitles={seedTitles}
      onSelect={select}
      onCenter={() => zoom("fit")}
    />
  );
  return (
    <div className="flex flex-col gap-8">
      <Button variant="secondary" className="md:hidden" onClick={() => setGraphOpen((open) => !open)}>
        {graphOpen ? "Close graph" : "Open graph"}
      </Button>
      <ObservatoryWindow label="Knowledge graph" className={cn(graphOpen ? "block" : "hidden md:block")}>
        {graph.truncated ? (
          <p className="border-b border-border bg-card px-4 py-2 text-sm text-muted-foreground">
            Showing the most salient entities only.
          </p>
        ) : null}
        <GraphToolbar
          names={graph.nodes.map((n) => n.name)}
          colorBy={colorBy}
          onColorBy={setColorBy}
          hidden={hidden}
          onToggleFamily={toggleFamily}
          onSearch={search}
          onZoom={zoom}
          onList={() => listRef.current?.scrollIntoView({ behavior: "smooth" })}
        />
        <div className="grid lg:grid-cols-12">
          <div className="lg:col-span-9">
            <EntityGraph
              graph={graph}
              colorBy={colorBy}
              hiddenFamilies={hidden}
              selectedId={selectedId}
              onSelect={select}
              onOpenList={() => listRef.current?.scrollIntoView({ behavior: "smooth" })}
              onOpenDetail={() => (wide ? detailRef.current?.focus() : setSheetOpen(true))}
              command={command}
            />
          </div>
          <aside aria-label="Entity details" className="hidden border-l border-border bg-card lg:col-span-3 lg:block lg:max-h-[max(30rem,calc(100dvh-12rem))] lg:overflow-y-auto">
            {detail}
          </aside>
        </div>
      </ObservatoryWindow>
      <div ref={listRef}>
        <EntityList
          rows={rows}
          types={types}
          type={type}
          sort={sort}
          selectedId={selectedId}
          onType={setType}
          onSort={setSort}
          onSelect={select}
        />
      </div>
      {!wide ? (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto">
            <SheetHeader>
              <SheetTitle>{selected?.name ?? "Entity"}</SheetTitle>
            </SheetHeader>
            {detail}
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}
