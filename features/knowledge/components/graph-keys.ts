import type { KeyboardEvent } from "react";

import { nearestInDirection, type Direction, type GraphNode } from "../graph-model";

const ARROWS: Readonly<Record<string, Direction>> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

export type GraphKeyContext = Readonly<{
  nodes: readonly GraphNode[];
  selectedId: string | null;
  select: (id: string | null) => void;
  /** N / Shift+N: step through the selected entity's visible neighbours. */
  cycle: (delta: 1 | -1) => void;
  openDetail: () => void;
  openList: () => void;
  zoomBy: (factor: number) => void;
  fit: () => void;
  blur: () => void;
}>;

const ZOOM_STEP = 1.25;

/** UI §9.3 keyboard map. Returns true when the key was handled (the caller then prevents the default). */
export function handleGraphKey(event: KeyboardEvent, ctx: GraphKeyContext): boolean {
  // Browser zoom chords (Ctrl/Cmd + plus, minus, 0) are not ours (WCAG 1.4.4).
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  const direction = ARROWS[event.key];
  if (direction) {
    const next = ctx.selectedId ? nearestInDirection(ctx.nodes, ctx.selectedId, direction) : ctx.nodes[0]?.id;
    if (next) ctx.select(next);
    return true;
  }
  switch (event.key) {
    case "n":
    case "N":
      ctx.cycle(event.shiftKey ? -1 : 1);
      return true;
    case "Enter":
      ctx.openDetail();
      return true;
    case "l":
    case "L":
      ctx.openList();
      return true;
    case "0":
      ctx.fit();
      return true;
    case "+":
    case "=":
      ctx.zoomBy(ZOOM_STEP);
      return true;
    case "-":
      ctx.zoomBy(1 / ZOOM_STEP);
      return true;
    case "Escape":
      if (ctx.selectedId) ctx.select(null);
      else ctx.blur();
      return true;
    default:
      return false;
  }
}
