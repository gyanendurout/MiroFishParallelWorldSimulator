/**
 * Contract stub (phase 4 plan §0.3 gate; remove when Lane B T3.3 lands, at the latest in T4.7.5).
 *
 * The run routes R16–R21 are not on main. These are the documented API.md R16/R19/R20/R21 shapes the live run page
 * reads, plus the page-level composition (scenario, segments, selected replica) the page loader builds from
 * several queries once they exist. Swapping to the real DTOs and queries is the whole removal.
 */
import type { RunStatusValue } from "@/components/shared/status-pill";
import type { GroupAggregate } from "@/lib/engine/schemas/metrics";
import type { RunProgress } from "@/lib/engine/schemas/progress";
import type { ReportSummaryDto } from "@/lib/engine/schemas/dto";

/** API.md R16 `RunSummaryDto`. */
export type RunSummaryDto = Readonly<{
  id: string;
  replicaIndex: number;
  seed: number;
  status: RunStatusValue;
  partialReason: string | null;
  currentRound: number;
  totalRounds: number;
  progress: RunProgress;
  costUsd: number;
}>;

/** API.md R16 `RunEventDto`: a scheduled world event. */
export type RunEventDto = Readonly<{ id: string; title: string; round: number; simMinute: number }>;

export type RoundWindowDto = Readonly<{ round: number; startMinute: number; hours: number }>;

/** The parts of R16 `RunGroupDto` this page reads (`config.schedule` is expanded server-side into `rounds`). */
export type RunGroupHeadDto = Readonly<{
  id: string;
  scenarioId: string;
  worldId: string;
  label: string;
  status: RunStatusValue;
  partialReason: string | null;
  costUsd: number;
  maxGroupCostUsd: number;
  stoppedAfter: string | null;
}>;

/** API.md R16 body (+ `rounds`, from `expandSchedule`). */
export type RunGroupStatusDto = Readonly<{
  runGroup: RunGroupHeadDto;
  runs: readonly RunSummaryDto[];
  events: readonly RunEventDto[];
  aggregate: GroupAggregate | null;
  reports: readonly ReportSummaryDto[];
  rounds: readonly RoundWindowDto[];
}>;

/** API.md `JobEventDto`. */
export type JobEventDto = Readonly<{
  seq: number;
  at: string;
  level: "debug" | "info" | "warn" | "error";
  code: string;
  message: string;
  stepId: string | null;
  data: Readonly<Record<string, unknown>>;
}>;

/** API.md R21 `PostDto`. */
export type PostAuthor =
  | Readonly<{ agentId: string; name: string; handle: string; segmentId: string | null; actorRole: string | null; influenceTier: string }>
  | Readonly<{ label: string }>;
export type PostDto = Readonly<{
  id: string;
  seq: number;
  round: number;
  simMinute: number;
  simLabel: string;
  platform: "feed" | "forum";
  kind: "post" | "reply" | "repost" | "quote" | "event";
  communitySlug: string | null;
  /** Forum thread roots carry a title (addendum G12 resolved). */
  title?: string | null;
  author: PostAuthor;
  parentPostId: string | null;
  rootPostId: string | null;
  quotedPostId: string | null;
  quoted: Readonly<{ id: string; seq: number; handle: string; excerpt: string }> | null;
  content: string;
  sentiment: number;
  topics: readonly string[];
  mentionsSubject: boolean;
  brandMentions: readonly string[];
  counts: Readonly<{ likes: number; replies: number; reposts: number; quotes: number; exposures: number }>;
  engagement: number;
  runEventId: string | null;
}>;

/** API.md R19 body (the parts the page reads). */
export type RunViewDto = Readonly<{
  run: Readonly<{ id: string; runGroupId: string; replicaIndex: number; status: RunStatusValue; progress: RunProgress }>;
  logs: Readonly<{ items: readonly JobEventDto[]; lastSeq: number }>;
}>;

/** Per-replica per-round values for "Show replicas" (R20, scalar keys only). */
export type ReplicaRounds = Readonly<{
  runId: string;
  replicaIndex: number;
  rounds: readonly Readonly<{ round: number; values: Readonly<Record<string, number | null>> }>[];
}>;

/** R20 per-round sentiment histogram of the selected replica. */
export type SentimentHistRow = Readonly<{ round: number; hist: readonly number[] }>;

export type RunSegmentRef = Readonly<{ id: string; name: string; colorSlot: number }>;

/** Everything the run page needs (PD-30: composed in the page loader from Lane B queries). */
export type RunPageData = Readonly<{
  status: RunGroupStatusDto;
  scenario: Readonly<{ id: string; title: string; question: string; templateLabel: string; subjectName: string }>;
  letter: string;
  segments: readonly RunSegmentRef[];
  agents: number;
  selected: RunViewDto;
  posts: Readonly<{ items: readonly PostDto[]; nextCursor: string | null }>;
  replicaRounds: readonly ReplicaRounds[];
  sentimentHist: readonly SentimentHistRow[];
  sharesOfVoice: Readonly<Record<string, number>>;
}>;
