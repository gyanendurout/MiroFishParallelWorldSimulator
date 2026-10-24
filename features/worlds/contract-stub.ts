/**
 * TEMPORARY contract stub (phase 4 plan §0.3 gate; remove when Lane B T3.3 lands, at the latest in T4.7.5).
 *
 * Worlds routes R10–R13 are not on main. These are the documented API.md R10/R11 shapes (built from the real engine
 * schemas) and stand-in actions that answer with the standard error envelope, so the UI shows its normal error toast.
 * Swapping the imports to `./actions` and `./queries` is the whole removal.
 */
import type { AgentAttributes, AgentBaseline, PersonaProfile } from "@/lib/engine/schemas/agent";
import type { Segment } from "@/lib/engine/schemas/population";
import type { WorldStats } from "@/lib/engine/schemas/world";

/** API.md R11 `AgentSummaryDto`. */
export type AgentSummaryDto = Readonly<{
  id: string;
  index: number;
  name: string;
  handle: string;
  segmentId: string | null;
  actorRole: string | null;
  activityTier: "lurker" | "occasional" | "regular" | "heavy";
  influenceTier: "nano" | "micro" | "macro";
  attributes: AgentAttributes;
  persona: PersonaProfile;
  baseline: AgentBaseline;
  promptTokens: number;
}>;

/** API.md R11 body (the parts the World tab reads). */
export type WorldPageDto = Readonly<{
  worldId: string;
  stats: WorldStats;
  segments: readonly (Segment & { colorSlot?: number; sampledCount: number })[];
  agents: readonly AgentSummaryDto[];
}>;

export type WorldAction = Readonly<{ world: { id: string } }>;
