export type EntityFamily = "person" | "organization" | "product" | "event" | "community" | "concept";
type EntityDto = Readonly<{
  id: string;
  name: string;
  type: string;
  salience: number;
  mentions: number;
  aliases: readonly string[];
  description: string;
  isSubject?: boolean;
}>;
type LinkDto = Readonly<{ id: string; source: string; target: string; type: string }>;
export type GraphNode = {
  id: string;
  name: string;
  type: string;
  family: EntityFamily;
  salience: number;
  mentions: number;
  relations: number;
  isSubject: boolean;
  x?: number;
  y?: number;
  fx?: number;
  fy?: number;
};
export type GraphLink = { id: string; source: string; target: string; type: string };
export type Direction = "left" | "right" | "up" | "down";

/** UI §3.9 glyph families: ● person · ■ organization/brand · ◆ product · ▲ event · ⬢ community/place · ○ concept. */
export const FAMILIES: readonly EntityFamily[] = [
  "person",
  "organization",
  "product",
  "event",
  "community",
  "concept",
];
const FAMILY: Readonly<Record<string, EntityFamily>> = {
  person: "person",
  organization: "organization",
  brand: "organization",
  product: "product",
  event: "event",
  community: "community",
  place: "community",
  concept: "concept",
  metric: "concept",
  policy: "concept",
};
const MIN_RADIUS = 4;
const RADIUS_SPAN = 10;
const TOP_LABELS = 12;

/** Fresh objects on every call: react-force-graph mutates the nodes it is given. */
export function toGraphData(
  dto: Readonly<{ nodes: readonly EntityDto[]; links: readonly LinkDto[] }>,
): { nodes: GraphNode[]; links: GraphLink[] } {
  const degree = new Map<string, number>();
  for (const link of dto.links) {
    for (const end of [link.source, link.target]) degree.set(end, (degree.get(end) ?? 0) + 1);
  }
  return {
    nodes: dto.nodes.map((n) => ({
      id: n.id,
      name: n.name,
      type: n.type,
      family: FAMILY[n.type] ?? "concept",
      salience: n.salience,
      mentions: n.mentions,
      relations: degree.get(n.id) ?? 0,
      isSubject: n.isSubject === true,
    })),
    links: dto.links.map((l) => ({ id: l.id, source: l.source, target: l.target, type: l.type })),
  };
}

export function nodeRadius(salience: number, maxSalience: number): number {
  if (maxSalience <= 0) return MIN_RADIUS;
  return MIN_RADIUS + RADIUS_SPAN * Math.sqrt(Math.max(0, salience) / maxSalience);
}

type Focus = Readonly<{
  hoveredId: string | null;
  selectedId: string | null;
  neighborIds: readonly string[];
}>;

export function labelIds(
  nodes: readonly GraphNode[],
  focus: Focus,
  top: number = TOP_LABELS,
): Set<string> {
  const ranked = nodes
    .toSorted((a, b) => b.salience - a.salience)
    .slice(0, top)
    .map((node) => node.id);
  const subject = nodes.filter((node) => node.isSubject).map((node) => node.id);
  const focused = [focus.hoveredId, focus.selectedId].filter((id): id is string => id !== null);
  return new Set([...ranked, ...subject, ...focus.neighborIds, ...focused]);
}

/** The scenario's subject hint (a name or alias), else the most salient product. */
export function findSubject(nodes: readonly EntityDto[], subjectHint: string | null): string | null {
  const hint = subjectHint?.trim().toLowerCase();
  const named = hint
    ? nodes.find(
        (n) => n.name.toLowerCase() === hint || n.aliases.some((a) => a.toLowerCase() === hint),
      )
    : undefined;
  const product = nodes
    .filter((n) => n.type === "product")
    .toSorted((a, b) => b.salience - a.salience)[0];
  return (named ?? product)?.id ?? null;
}

const VECTOR: Readonly<Record<Direction, readonly [number, number]>> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

type Placed = Readonly<{ id: string; x?: number; y?: number }>;

/** Nearest node within ±45° of the arrow's direction (canvas y grows downward). */
export function nearestInDirection(
  nodes: readonly Placed[],
  fromId: string,
  direction: Direction,
): string | null {
  const from = nodes.find((n) => n.id === fromId);
  if (from?.x === undefined || from.y === undefined) return null;
  const [dx, dy] = VECTOR[direction];
  const candidates = nodes.flatMap((n) => {
    if (n.id === fromId || n.x === undefined || n.y === undefined) return [];
    const vx = n.x - from.x!;
    const vy = n.y - from.y!;
    const distance = Math.hypot(vx, vy);
    return distance > 0 && (vx * dx + vy * dy) / distance >= Math.SQRT1_2
      ? [{ id: n.id, distance }]
      : [];
  });
  return candidates.toSorted((a, b) => a.distance - b.distance)[0]?.id ?? null;
}

export function cycleNeighbor(
  neighborIds: readonly string[],
  currentId: string | null,
  delta: 1 | -1,
): string | null {
  if (neighborIds.length === 0) return null;
  const index = currentId === null ? -1 : neighborIds.indexOf(currentId);
  const fallback = delta === 1 ? 0 : neighborIds.length - 1;
  const next = index === -1 ? fallback : (index + delta + neighborIds.length) % neighborIds.length;
  return neighborIds[next] ?? null;
}

export function selectionAnnouncement(
  node: Readonly<{ name: string; type: string; relations: number }>,
  index: number,
  total: number,
): string {
  const noun = node.relations === 1 ? "relation" : "relations";
  return `${node.name}, ${node.type}, ${node.relations} ${noun}, ${index + 1} of ${total}`;
}

/** Ids of nodes linked to `id` (either direction). Works on DTO links (string ids). */
export function neighborsOf(links: readonly LinkDto[], id: string): string[] {
  const ids = links.flatMap((l) => (l.source === id ? [l.target] : l.target === id ? [l.source] : []));
  return [...new Set(ids)];
}
