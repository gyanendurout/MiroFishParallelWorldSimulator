"use client";

import { MaximizeIcon, MinusIcon, PlusIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { SegmentedControl } from "@/components/shared/segmented-control";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { FAMILIES, type EntityFamily } from "../graph-model";
import type { ColorBy } from "./entity-graph-canvas";

const GLYPH: Readonly<Record<EntityFamily, string>> = {
  person: "●",
  organization: "■",
  product: "◆",
  event: "▲",
  community: "⬢",
  concept: "○",
};
const LABEL: Readonly<Record<EntityFamily, string>> = {
  person: "People",
  organization: "Organizations and brands",
  product: "Products",
  event: "Events",
  community: "Communities and places",
  concept: "Concepts",
};

type ToolbarProps = Readonly<{
  names: readonly string[];
  colorBy: ColorBy;
  onColorBy: (value: ColorBy) => void;
  hidden: ReadonlySet<EntityFamily>;
  onToggleFamily: (family: EntityFamily) => void;
  onSearch: (name: string) => void;
  onZoom: (kind: "fit" | "in" | "out") => void;
  onList: () => void;
}>;

/** An opaque bar above the graticule (UI §6.3): search (`/` focuses it), colour by, family toggles, zoom, list view. */
export function GraphToolbar(props: ToolbarProps) {
  const searchRef = useRef<HTMLInputElement>(null);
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
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-border bg-card px-4 py-2 text-foreground">
      <label className="flex items-center gap-2 text-sm">
        <span className="sr-only">Find an entity</span>
        <input
          ref={searchRef}
          list="entity-names"
          type="search"
          placeholder="Find an entity ( / )"
          onChange={(event) => props.onSearch(event.target.value)}
          className="h-9 w-48 rounded-md border border-input bg-background px-3 text-base md:text-md pointer-coarse:h-11"
        />
        <datalist id="entity-names">
          {props.names.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </label>
      <SegmentedControl
        label="Colour by"
        name="graph-color-by"
        value={props.colorBy}
        onChange={props.onColorBy}
        options={[
          { value: "salience", label: "Salience" },
          { value: "type", label: "Type" },
        ]}
      />
      <div role="group" aria-label="Show entity types" className="flex gap-1">
        {FAMILIES.map((family) => {
          const shown = !props.hidden.has(family);
          return (
            <button
              key={family}
              type="button"
              aria-pressed={shown}
              aria-label={LABEL[family]}
              title={LABEL[family]}
              onClick={() => props.onToggleFamily(family)}
              className={cn(
                "grid size-8 place-items-center rounded-md border text-base transition-colors duration-(--dur-2) pointer-coarse:size-11",
                shown ? "border-border-strong bg-card" : "border-transparent text-muted-foreground opacity-60",
              )}
            >
              <span aria-hidden>{GLYPH[family]}</span>
            </button>
          );
        })}
      </div>
      <div className="ml-auto flex items-center gap-1">
        <Button variant="ghost" size="icon-sm" aria-label="Zoom out" onClick={() => props.onZoom("out")}>
          <MinusIcon aria-hidden />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Zoom in" onClick={() => props.onZoom("in")}>
          <PlusIcon aria-hidden />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Fit graph to view" onClick={() => props.onZoom("fit")}>
          <MaximizeIcon aria-hidden />
        </Button>
        <Button variant="ghost" size="sm" onClick={props.onList}>
          List view
        </Button>
      </div>
    </div>
  );
}
