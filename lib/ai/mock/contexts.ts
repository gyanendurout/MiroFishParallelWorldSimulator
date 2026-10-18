import type { ChartSpecLLM } from "@/lib/engine/schemas/chart-spec";
import type {
  ActivityTier,
  ActorRole,
  EntityType,
  PanelQuestionType,
  Platform,
  VerdictValue,
} from "@/lib/engine/schemas/enums";
import type { Community, FixedSegment } from "@/lib/engine/schemas/population";
import type { ReportSectionDraftLLM } from "@/lib/engine/schemas/report";

/**
 * `mockContext` per purpose (ENGINE.md section 19): the engine builds these from stored rows, and
 * mock output is a pure function of (context, stream key). Phase 2 prompt builders produce both the
 * real prompt and this context from the same inputs.
 */
export interface KgExtractMock {
  readonly chunkText: string;
}
export interface KgMergeMock {
  readonly pairs: readonly { readonly a: string; readonly b: string }[];
}
export interface PopulationSpecMock {
  readonly subjectHint: string | null;
  readonly isPublic: boolean;
  readonly entities: readonly {
    readonly name: string;
    readonly type: EntityType;
    readonly salience: number;
  }[];
  readonly facts: readonly string[];
  /** Library or user segments (shares as fractions), else null for the five template segments. */
  readonly fixedSegments: readonly FixedSegment[] | null;
  /** Template default communities (lib/templates scenario template). */
  readonly communities: readonly Community[];
  /** Actor overlay (ENGINE.md section 3.4), in overlay order. */
  readonly actors: readonly {
    readonly key: string;
    readonly name: string;
    readonly role: ActorRole;
  }[];
  readonly worldVariables: Readonly<Record<string, string | number | boolean>>;
}
export interface PersonaBatchMock {
  readonly subjectName: string;
  readonly agents: readonly {
    readonly index: number;
    readonly age: number;
    readonly segmentId: string;
    readonly segmentName: string;
    readonly segmentDescription: string;
    readonly region: string;
    readonly interests: readonly string[];
    readonly extraversion: number;
    readonly agreeableness: number;
    readonly aware: boolean;
    readonly baselineSentiment: number;
  }[];
}
export interface SeedPostsMock {
  readonly subjectName: string;
  readonly subjectIsPublic: boolean;
  readonly posts: readonly {
    readonly ref: number;
    readonly platform: Platform;
    readonly topics: readonly string[];
  }[];
}
export interface AgentTurnMock {
  readonly activityTier: ActivityTier;
  readonly priceSensitivity: number;
  readonly hasPriceVariable: boolean;
  readonly previous: {
    readonly awareness: number;
    readonly sentiment: number;
    readonly intent: number;
    readonly confidence: number;
  };
  readonly baseline: { readonly sentiment: number; readonly intent: number };
  /** Items in prompt order; P1 (or T1) is the first. */
  readonly shown: readonly {
    readonly ref: string;
    readonly sentiment: number;
    readonly authorHandle: string | null;
  }[];
  readonly exposedToSubject: boolean;
  readonly subjectName: string;
  readonly segmentConcerns: readonly string[];
  readonly interestTags: readonly string[];
  readonly platformsUsed: readonly Platform[];
  readonly community: string | null;
}
export interface MemorySummaryMock {
  readonly notes: readonly string[];
}
export interface NarrativesMock {
  readonly posts: readonly {
    readonly ref: string;
    readonly sentiment: number;
    readonly topics: readonly string[];
    readonly engagement: number;
    readonly segmentId: string | null;
  }[];
  /** Group sizes of the previous window by key `<tone>:<topic>` (momentum). */
  readonly previousGroupSizes: Readonly<Record<string, number>>;
  readonly negShare: number;
}
export interface ReportSectionMock {
  readonly sectionId: string;
  /** One paragraph per required input, numbers already filled from finals and lifts. */
  readonly paragraphs: readonly string[];
  readonly quotes: readonly { readonly ref: string; readonly content: string }[];
  readonly charts: readonly ChartSpecLLM[];
  readonly risks: ReportSectionDraftLLM["risks"];
  readonly recommendations: readonly string[];
  readonly complianceConditions: readonly { readonly text: string; readonly open: boolean }[];
}
export interface ReportSummaryMock {
  readonly subjectName: string;
  readonly baselineLabel: string;
  readonly ruleVerdict: VerdictValue | null;
  readonly bottomLine: string | null;
  readonly sectionTitles: readonly string[];
  readonly predictions: readonly {
    readonly metric: string;
    readonly letter: string;
    readonly label: string;
  }[];
}
export interface PanelMockQuestion {
  readonly id: string;
  readonly type: PanelQuestionType;
  readonly text: string;
  readonly scale?: { readonly min: number; readonly max: number };
  readonly options?: readonly string[];
  readonly choiceMode?: "single" | "best_worst";
  readonly prices?: readonly number[];
}
export interface PanelMockAgent {
  readonly ref: string;
  readonly priceSensitivity: number;
  readonly intent: number;
  readonly sentiment: number;
  /** Affinity per option of each choice question (highest wins). */
  readonly affinities: Readonly<Record<string, readonly number[]>>;
}
export interface PanelAnswerMock {
  readonly agent: PanelMockAgent;
  readonly questions: readonly PanelMockQuestion[];
  /** Price variable or ladder median. */
  readonly basePrice: number;
  /** Values are drawn from `<valueSeedKey>:<agentRef>` so panel_map recomputes the same numbers. */
  readonly valueSeedKey: string;
}
export interface PanelMapMock {
  readonly agents: readonly PanelMockAgent[];
  readonly questions: readonly PanelMockQuestion[];
  readonly basePrice: number;
  readonly valueSeedKey: string;
}
export interface InterviewChatMock {
  readonly stanceText: string;
  readonly sentiment: number;
  readonly memorySummary: string;
  readonly worldVariables: Readonly<Record<string, string | number | boolean>>;
  readonly question: string;
}
