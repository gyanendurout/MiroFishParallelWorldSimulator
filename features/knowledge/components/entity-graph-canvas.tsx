"use client";

import ForceGraph2D, { type ForceGraphMethods, type NodeObject } from "react-force-graph-2d";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";

import { useChartColors, type ChartColors } from "@/components/charts/use-chart-colors";
import { useElementSize } from "@/components/shared/use-element-size";
import { usePrefersReducedMotion } from "@/components/shared/use-media-query";

import {
  FAMILIES,
  cycleNeighbor,
  labelIds,
  neighborsOf,
  nodeRadius,
  selectionAnnouncement,
  toGraphData,
  type EntityFamily,
  type GraphNode,
} from "../graph-model";
import type { KnowledgeGraphDto } from "../queries";
import { drawNode } from "./draw-node";
import { handleGraphKey } from "./graph-keys";

export type ColorBy = "salience" | "type";
type Command = Readonly<{ id: number; kind: "fit" | "in" | "out" }>;
type CanvasProps = Readonly<{
  graph: Pick<KnowledgeGraphDto, "nodes" | "links">;
  colorBy: ColorBy;
  hiddenFamilies: ReadonlySet<EntityFamily>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onOpenList: () => void;
  onOpenDetail: () => void;
  /** Bumped by the toolbar: "fit" or a zoom step. */
  command: Command | null;
}>;

const WARMUP_TICKS = 120;
const COOLDOWN_MS = 2_000;
const ZOOM_STEP = 1.25;
const ZOOM_MS = 200;
const FIT_MS = 400;
const FIT_PADDING = 40;
const FONT_PX = 12;
const DIM_ALPHA = 0.25;
const SEQ_BUCKETS = 5;
const POINTER_PAD = 4;
const FALLBACK_HEIGHT = 480;

function fillFor(node: GraphNode, colors: ChartColors, colorBy: ColorBy, maxSalience: number): string {
  if (node.isSubject) return colors.signal;
  if (colorBy === "type") return colors.cat[FAMILIES.indexOf(node.family)] ?? colors.axis;
  const bucket = Math.min(SEQ_BUCKETS - 1, Math.floor((node.salience / (maxSalience || 1)) * SEQ_BUCKETS));
  return colors.seq[bucket] ?? colors.axis;
}

function useVisibleGraph({ graph, hiddenFamilies }: CanvasProps) {
  return useMemo(() => {
    const data = toGraphData(graph);
    const nodes = data.nodes.filter((node) => !hiddenFamilies.has(node.family));
    const ids = new Set(nodes.map((node) => node.id));
    const links = data.links.filter((l) => ids.has(String(l.source)) && ids.has(String(l.target)));
    return { nodes, links };
  }, [graph, hiddenFamilies]);
}

/** Zoom/fit commands from the toolbar. */
function useCommands(fg: RefObject<ForceGraphMethods | undefined>, command: Command | null): void {
  useEffect(() => {
    const handle = fg.current;
    if (!command || !handle) return;
    if (command.kind === "fit") handle.zoomToFit(FIT_MS, FIT_PADDING);
    else handle.zoom(handle.zoom() * (command.kind === "in" ? ZOOM_STEP : 1 / ZOOM_STEP), ZOOM_MS);
  }, [command, fg]);
}

/** The canvas: d3-force layout settled off-screen, drawn with token colours, with the UI §9.3 keyboard map. */
export function EntityGraphCanvas(props: CanvasProps) {
  const { graph, colorBy, selectedId, onSelect } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fg = useRef<ForceGraphMethods | undefined>(undefined);
  const [sizeRef, size] = useElementSize<HTMLDivElement>();
  const colors = useChartColors(containerRef);
  const reducedMotion = usePrefersReducedMotion();
  const data = useVisibleGraph(props);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const maxSalience = useMemo(() => Math.max(0, ...data.nodes.map((n) => n.salience)), [data]);
  const focusId = hoveredId ?? selectedId;
  const neighbors = useMemo(() => (focusId ? neighborsOf(graph.links, focusId) : []), [graph.links, focusId]);
  const labels = useMemo(
    () => labelIds(data.nodes, { hoveredId, selectedId, neighborIds: neighbors }),
    [data.nodes, hoveredId, selectedId, neighbors],
  );
  useCommands(fg, props.command);

  const select = useCallback(
    (id: string | null) => {
      onSelect(id);
      const node = data.nodes.find((n) => n.id === id);
      if (node) setAnnouncement(selectionAnnouncement(node, data.nodes.indexOf(node), data.nodes.length));
    },
    [data.nodes, onSelect],
  );
  /** N / Shift+N cycle the selected entity's visible neighbours; the ring survives the selection moving onto one. */
  const cycleRing = useRef<{ anchor: string; ids: readonly string[] } | null>(null);
  const cycle = (delta: 1 | -1) => {
    if (!selectedId) return;
    const ring = cycleRing.current;
    const continuing = ring !== null && (ring.anchor === selectedId || ring.ids.includes(selectedId));
    if (!continuing) {
      const visible = new Set(data.nodes.map((n) => n.id));
      cycleRing.current = { anchor: selectedId, ids: neighborsOf(graph.links, selectedId).filter((id) => visible.has(id)) };
    }
    const active = cycleRing.current;
    if (!active) return;
    const next = cycleNeighbor(active.ids, active.ids.includes(selectedId) ? selectedId : null, delta);
    if (next) select(next);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const handled = handleGraphKey(event, {
      nodes: data.nodes,
      selectedId,
      cycle,
      select,
      openDetail: props.onOpenDetail,
      openList: props.onOpenList,
      zoomBy: (factor) => fg.current?.zoom((fg.current?.zoom() ?? 1) * factor, ZOOM_MS),
      fit: () => fg.current?.zoomToFit(FIT_MS, FIT_PADDING),
      blur: () => containerRef.current?.blur(),
    });
    if (handled) event.preventDefault();
  };

  const paint = (node: NodeObject, ctx: CanvasRenderingContext2D) => {
    if (!colors) return;
    const n = node as GraphNode;
    const dimmed = focusId !== null && n.id !== focusId && !neighbors.includes(n.id);
    drawNode(ctx, {
      x: n.x ?? 0,
      y: n.y ?? 0,
      radius: nodeRadius(n.salience, maxSalience),
      family: n.family,
      fill: fillFor(n, colors, colorBy, maxSalience),
      ring: n.isSubject || n.id === selectedId ? colors.ink : null,
      alpha: dimmed ? DIM_ALPHA : 1,
      label: labels.has(n.id) ? n.name : null,
      halo: colors.card,
      ink: colors.ink,
      fontPx: FONT_PX,
    });
  };
  const linkWidth = (link: { source?: unknown; target?: unknown }) => {
    const ends = [link.source, link.target].map((e) => (typeof e === "object" && e ? (e as GraphNode).id : e));
    return focusId && ends.includes(focusId) ? 1.5 : 1;
  };

  return (
    <div
      ref={(node) => {
        containerRef.current = node;
        sizeRef(node);
      }}
      tabIndex={0}
      role="application"
      aria-roledescription="knowledge graph"
      aria-label={`Knowledge graph, ${data.nodes.length} entities. Arrow keys move between entities.`}
      onKeyDown={onKeyDown}
      className="h-[max(30rem,calc(100dvh-12rem))] w-full cursor-grab rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {colors && size.width > 0 ? (
        <ForceGraph2D
          ref={fg}
          width={size.width}
          height={size.height || FALLBACK_HEIGHT}
          graphData={data}
          backgroundColor="transparent"
          warmupTicks={WARMUP_TICKS}
          cooldownTime={reducedMotion ? 0 : COOLDOWN_MS}
          minZoom={0.25}
          maxZoom={4}
          nodeRelSize={1}
          nodeCanvasObjectMode={() => "replace"}
          nodeCanvasObject={paint}
          nodePointerAreaPaint={(node, color, ctx) => {
            const n = node as GraphNode;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(n.x ?? 0, n.y ?? 0, nodeRadius(n.salience, maxSalience) + POINTER_PAD, 0, Math.PI * 2);
            ctx.fill();
          }}
          linkColor={() => colors.axis}
          linkWidth={linkWidth}
          onNodeHover={(node) => setHoveredId((node as GraphNode | null)?.id ?? null)}
          onNodeClick={(node) => select((node as GraphNode).id)}
          onBackgroundClick={() => select(null)}
          onNodeDragEnd={(node) => {
            node.fx = node.x;
            node.fy = node.y;
          }}
        />
      ) : null}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
