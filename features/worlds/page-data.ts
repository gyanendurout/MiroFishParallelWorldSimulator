import type { AgentSummaryDto } from "@/lib/engine/schemas/dto";
import type { Segment } from "@/lib/engine/schemas/population";
import type { WorldStats } from "@/lib/engine/schemas/world";

export type { AgentSummaryDto };

/** What the World tab reads, composed in `app/` from `getWorldView` (R11): stats, segments with counts, every agent. */
export type WorldPageData = Readonly<{
  worldId: string;
  stats: WorldStats;
  segments: readonly (Segment & { colorSlot?: number; sampledCount: number })[];
  agents: readonly AgentSummaryDto[];
}>;
