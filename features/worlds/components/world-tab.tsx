import { SegmentBar, type SegmentSlice } from "@/components/charts/segment-bar";
import { Callout } from "@/components/shared/callout";
import { formatDate } from "@/lib/utils/format";

import type { WorldPageData } from "../page-data";
import { assignColorSlots } from "../view-models";
import { AgentTable } from "./agent-table";
import { BuildWorldPanel, type BuildHandlers } from "./build-world-panel";
import { DiversityStats } from "./diversity-stats";
import { SegmentCards } from "./segment-cards";
import { WorldVersionMenu, type WorldVersion } from "./world-version-menu";

export type WorldSummary = Readonly<{
  id: string;
  version: number;
  status: string;
  builtAt: string | null;
  createdAt: string;
  progress: { phase: string; done: number; total: number } | null;
  error: { message: string } | null;
}>;

type WorldTabProps = Readonly<{
  scenarioId: string;
  worlds: readonly WorldSummary[];
  versions: readonly WorldVersion[];
  /** The world shown (`?world=`), else the newest. */
  selectedId: string | null;
  /** Segments and agents of the shown world; null while the world has no spec or stats yet. */
  page: WorldPageData | null;
  interviewGroupId: string | null;
  handlers: BuildHandlers;
}>;

function toSlices(page: WorldPageData, slots: Readonly<Record<string, number>>): SegmentSlice[] {
  return page.segments.map((segment) => ({
    id: segment.id,
    name: segment.name,
    share: segment.share,
    agents: segment.sampledCount,
    slot: slots[segment.id] ?? 1,
  }));
}

/** UI §6.3 World: version strip → SegmentBar → segment cards → diversity row → agent table. */
export function WorldTab({ scenarioId, worlds, versions, selectedId, page, interviewGroupId, handlers }: WorldTabProps) {
  const newest = worlds.toSorted((a, b) => b.version - a.version)[0] ?? null;
  const world = worlds.find((w) => w.id === selectedId) ?? newest;
  if (!world || world.status !== "ready") {
    return <BuildWorldPanel scenarioId={scenarioId} world={world} handlers={handlers} />;
  }
  const isOld = newest !== null && world.version < newest.version;
  const slots = page ? assignColorSlots(page.segments.map((s) => ({ id: s.id, share: s.share, colorSlot: s.colorSlot }))) : {};
  const lookup = new Map(page?.segments.map((s) => [s.id, { name: s.name, slot: slots[s.id] ?? 1 }]) ?? []);
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-3 border-b border-border pb-4">
        <WorldVersionMenu scenarioId={scenarioId} versions={versions} currentId={world.id} tab="world" />
        <span className="readout text-sm text-muted-foreground">
          built {formatDate(world.builtAt ?? world.createdAt)}
        </span>
      </div>
      {isOld ? (
        <p className="bg-world-wash px-4 py-2 text-sm text-world-ink">
          World v{world.version} (read-only)
          {versions.find((v) => v.id === world.id)?.usedBy.length
            ? `, used by Run ${versions.find((v) => v.id === world.id)?.usedBy.join(" and ")}`
            : ""}
          .
        </p>
      ) : null}
      {page ? (
        <>
          <SegmentBar segments={toSlices(page, slots)} label="Population by segment" />
          <SegmentCards segments={page.segments} slots={slots} />
          <DiversityStats stats={page.stats} />
          <AgentTable agents={page.agents} segments={lookup} interviewGroupId={interviewGroupId} />
        </>
      ) : (
        <Callout variant="limitation" title="Segment details aren’t available yet.">
          <p>The world is built. Its segments and agents appear here once the worlds service reports them.</p>
        </Callout>
      )}
    </div>
  );
}
