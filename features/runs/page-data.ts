import type { ReportTemplate } from "@/lib/engine/schemas/enums";
import type {
  JobEventDto,
  PostAuthorDto,
  PostDto,
  RunEventDto,
  RunSummaryDto,
  SegmentRefDto,
} from "@/lib/engine/schemas/dto";

import type { RunGroupStatusDto, RunViewDto } from "./queries";

export type {
  JobEventDto,
  PostDto,
  RunEventDto,
  RunGroupStatusDto,
  RunSummaryDto,
  RunViewDto,
};
export type PostAuthor = PostAuthorDto;
export type RunSegmentRef = SegmentRefDto;
export type { RoundWindowDto } from "./queries";

/** Per-replica per-round values for "Show replicas" (R20, scalar keys only). */
export type ReplicaRounds = Readonly<{
  runId: string;
  replicaIndex: number;
  rounds: readonly Readonly<{ round: number; values: Readonly<Record<string, number | null>> }>[];
}>;

/** R20 per-round sentiment histogram of the selected replica. */
export type SentimentHistRow = Readonly<{ round: number; hist: readonly number[] }>;

/** Everything the run page needs (PD-30): composed in the page loader from the Lane B queries. */
export type RunPageData = Readonly<{
  status: RunGroupStatusDto;
  scenario: Readonly<{ id: string; title: string; question: string; templateLabel: string; subjectName: string; reportTemplate: ReportTemplate }>;
  letter: string;
  segments: readonly RunSegmentRef[];
  agents: number;
  selected: RunViewDto;
  posts: Readonly<{ items: readonly PostDto[]; nextCursor: string | null }>;
  replicaRounds: readonly ReplicaRounds[];
  sentimentHist: readonly SentimentHistRow[];
  sharesOfVoice: Readonly<Record<string, number>>;
}>;
