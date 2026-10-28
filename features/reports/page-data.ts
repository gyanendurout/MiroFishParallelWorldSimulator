import type { ReportDto, SegmentRefDto } from "@/lib/engine/schemas/dto";

import type { ChartSourcesDto } from "./chart-sources";
import type { CitedPostDto, ReportViewDto } from "./queries";

export type { ChartSourcesDto, CitedPostDto, ReportDto, ReportViewDto, SegmentRefDto };

export type ReportGroupRef = Readonly<{ id: string; label: string; letter: string; worldId: string; baseSeed: number }>;

/** Everything the report page needs (PD-30): R23 plus the scenario and run groups the loader composes. */
export type ReportPageData = ReportViewDto &
  Readonly<{
    scenario: Readonly<{ id: string; title: string; question: string }>;
    templateLabel: string;
    groups: readonly ReportGroupRef[];
    agents: number;
    days: number;
  }>;
