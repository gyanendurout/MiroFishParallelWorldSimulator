import type {
  AgentSummaryDto,
  ChatInterviewDto,
  InterviewDto,
  PanelInterviewDto,
} from "@/lib/engine/schemas/dto";
import type {
  ChatTurn,
  GgResult,
  PanelAnswerRecord,
  PanelQuestion,
  PanelResults,
  PsmResult,
} from "@/lib/engine/schemas/interview";

export type {
  AgentSummaryDto,
  ChatInterviewDto,
  ChatTurn,
  GgResult,
  InterviewDto,
  PanelAnswerRecord,
  PanelInterviewDto,
  PanelQuestion,
  PanelResults,
  PsmResult,
};

export type InterviewStatus = InterviewDto["status"];

/** The agent card fields the picker needs (baseline values, PD-36), from R11. */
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
}>;

/** R27 dry-run and create results. */
export type PanelEstimate = Readonly<{ calls: number; usd: number }>;
