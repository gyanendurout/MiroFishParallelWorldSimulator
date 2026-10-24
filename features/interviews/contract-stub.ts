/**
 * TEMPORARY contract stub (phase 4 plan §0.3 gate; remove when Lane B T3.3 lands, at the latest in T4.7.5).
 *
 * Interview routes R26–R29 and the world read R11 are not on main. These are the documented API.md shapes (built
 * from the real engine schemas) that the interview page reads. `./stub-actions` answers the two server actions;
 * `./fixtures` serves `fx-*` ids under USE_FIXTURES. Swapping to the real `queries` and `actions` is the removal.
 */
import type {
  ChatTurn,
  GgResult,
  PanelAnswerRecord,
  PanelQuestion,
  PanelResults,
  PsmResult,
} from "@/lib/engine/schemas/interview";

export type { ChatTurn, GgResult, PanelAnswerRecord, PanelQuestion, PanelResults, PsmResult };

export type InterviewStatus = "active" | "queued" | "running" | "completed" | "failed";

/** API.md R11 agent card fields the picker needs (baseline values, PD-36). */
export type PickerAgentDto = Readonly<{
  id: string;
  index: number;
  name: string;
  handle: string;
  segmentId: string | null;
  influenceTier: "nano" | "micro" | "macro";
  baseline: Readonly<{ sentiment: number; intent: number }>;
}>;

export type SegmentInfoDto = Readonly<{
  id: string;
  name: string;
  slot: number;
  agents: number;
}>;

/** API.md R28 `InterviewDto`. */
export type ChatInterviewDto = Readonly<{
  kind: "chat";
  id: string;
  status: InterviewStatus;
  agentId: string;
  replicaIndex: number;
  transcript: readonly ChatTurn[];
}>;
export type PanelInterviewDto = Readonly<{
  kind: "panel";
  id: string;
  status: InterviewStatus;
  title: string;
  replicaIndex: number;
  panel: Readonly<{ questions: readonly PanelQuestion[]; agentCount: number }>;
  progress: Readonly<{ answered: number; total: number }>;
  results: PanelResults | null;
  /** Only with `?include=answers` (CSV export, FR-EXP-03). */
  answers?: readonly PanelAnswerRecord[];
  /** R27 `estimate.usd`, kept on the view so the header can state the cost. */
  estimateUsd?: number;
}>;
export type InterviewDto = ChatInterviewDto | PanelInterviewDto;

export type ReplicaStateDto = Readonly<{ index: number; currentRound: number }>;

/** Everything the page needs about one run group (composed in `app/`, PD-30). */
export type InterviewWorkspace = Readonly<{
  groupId: string;
  label: string;
  scenarioId: string;
  scenarioTitle: string;
  variables: Readonly<Record<string, unknown>>;
  replicas: readonly ReplicaStateDto[];
  segments: readonly SegmentInfoDto[];
  agents: readonly PickerAgentDto[];
  /** Why the agent list is empty (no world read yet), shown instead of the picker. */
  unavailable: string | null;
}>;

/** R27 dry-run and create results. */
export type PanelEstimate = Readonly<{ calls: number; usd: number }>;
export type CreatedPanel = Readonly<{ interview: Readonly<{ id: string }>; estimate: PanelEstimate }>;

export function isFixtureId(id: string): boolean {
  return id.startsWith("fx-");
}
