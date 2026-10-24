import { formatPercent } from "@/lib/utils/format";

type AgentLike = Readonly<{
  id: string;
  name: string;
  handle: string;
  segmentId: string | null;
  influenceTier: string;
  attributes: Readonly<{ age: number }>;
  baseline: Readonly<{ sentiment: number; intent: number }>;
}>;
export type AgentSortKey = "name" | "age" | "sentiment" | "intent" | "influence";
export type AgentSort = Readonly<{ key: AgentSortKey; direction: "ascending" | "descending" }>;
export type AgentFilters = Readonly<{
  query: string;
  segments: ReadonlySet<string>;
  influence: string | null;
  sort: AgentSort | null;
}>;
type SegmentSlotInput = Readonly<{ id: string; share: number; colorSlot?: number | null }>;
type DiversityInput = Readonly<{
  ageSpan: readonly [number, number];
  regions: number;
  influenceTiers: Readonly<Record<string, number>>;
  skepticShare: number;
  baselineSentiment: Readonly<{ mean: number; sd: number }>;
}>;

const INFLUENCE_RANK: Readonly<Record<string, number>> = { nano: 0, micro: 1, macro: 2 };
const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const LAST_SLOT = 8;

function sortValue(agent: AgentLike, key: AgentSortKey): number | string {
  switch (key) {
    case "name":
      return agent.name;
    case "age":
      return agent.attributes.age;
    case "sentiment":
      return agent.baseline.sentiment;
    case "intent":
      return agent.baseline.intent;
    case "influence":
      return INFLUENCE_RANK[agent.influenceTier] ?? 0;
  }
}

function matches(agent: AgentLike, filters: AgentFilters, needle: string): boolean {
  const inSegment =
    filters.segments.size === 0 ||
    (agent.segmentId !== null && filters.segments.has(agent.segmentId));
  const inTier = filters.influence === null || agent.influenceTier === filters.influence;
  const found =
    needle === "" ||
    agent.name.toLowerCase().includes(needle) ||
    agent.handle.toLowerCase().includes(needle);
  return inSegment && inTier && found;
}

/** Filters combine with AND; search matches name or handle (a leading @ is ignored), case-insensitive. */
export function selectAgents<A extends AgentLike>(
  agents: readonly A[],
  filters: AgentFilters,
): A[] {
  const needle = filters.query.trim().replace(/^@/, "").toLowerCase();
  const kept = agents.filter((agent) => matches(agent, filters, needle));
  const { sort } = filters;
  if (!sort) return kept;
  const sign = sort.direction === "ascending" ? 1 : -1;
  return kept.toSorted((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    return sign * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y)));
  });
}

/** UI §7.2: stored slots win; missing ones get the free slots 1–8 by descending share. */
export function assignColorSlots(segments: readonly SegmentSlotInput[]): Record<string, number> {
  const taken = new Set(segments.flatMap((s) => (s.colorSlot ? [s.colorSlot] : [])));
  const free = SLOTS.filter((slot) => !taken.has(slot));
  const missing = segments.filter((s) => !s.colorSlot).toSorted((a, b) => b.share - a.share);
  const assigned = Object.fromEntries(missing.map((s, i) => [s.id, free[i] ?? LAST_SLOT]));
  const stored = Object.fromEntries(
    segments.flatMap((s) => (s.colorSlot ? [[s.id, s.colorSlot]] : [])),
  );
  return { ...assigned, ...stored };
}

export function diversityRows(stats: DiversityInput): { label: string; value: string }[] {
  const tiers = ["nano", "micro", "macro"].map((t) => `${stats.influenceTiers[t] ?? 0} ${t}`);
  return [
    { label: "Age span", value: `${stats.ageSpan[0]}–${stats.ageSpan[1]}` },
    { label: "Regions", value: String(stats.regions) },
    { label: "Influence", value: tiers.join(" · ") },
    { label: "Skeptic share", value: formatPercent(stats.skepticShare) },
    { label: "Stance spread", value: `SD ${stats.baselineSentiment.sd.toFixed(2)}` },
  ];
}
