/**
 * TEMPORARY fixtures (USE_FIXTURES=1; removed in T4.7.5). Ids start with `fx-` (PD-16), so Lane B's actions reject
 * them. Deterministic: the same call always returns the same page data, so screenshots are stable.
 */
import type { GroupAggregate } from "@/lib/engine/schemas/metrics";
import { SCALAR_METRIC_KEYS, SEGMENT_METRIC_KEYS } from "@/lib/engine/schemas/metrics";
import type { RunProgress } from "@/lib/engine/schemas/progress";
import type { RunStatusValue } from "@/components/shared/status-pill";
import { formatRoundLabel } from "@/lib/utils/format";

import type {
  ReplicaRounds,
  RoundWindowDto,
  RunEventDto,
  RunPageData,
  RunSegmentRef,
  RunSummaryDto,
  SentimentHistRow,
} from "./contract-stub";
import { fixtureLogs, fixturePosts, FIXTURE_EVENT_ROUNDS } from "./fixture-posts";

const TOTAL_ROUNDS = 16;
const ROUND_HOURS = 6;
const FIRST_START = 540;
const AGENTS = 80;
const PAGE_SIZE = 50;
const NOW = "2026-10-18T14:30:00.000Z";
const EVENT_TITLES = ["Price reveal", "Review lands", "Competitor price cut"] as const;

const SEGMENTS: readonly RunSegmentRef[] = [
  { id: "club", name: "Club grinders", colorSlot: 3 },
  { id: "rec", name: "Weekend recreationals", colorSlot: 4 },
  { id: "value", name: "Value seekers", colorSlot: 5 },
  { id: "pros", name: "Pro-circuit followers", colorSlot: 2 },
];
const SEGMENT_SHIFT: Readonly<Record<string, number>> = { club: 0.12, rec: -0.04, value: -0.1, pros: 0.06 };

type Spec = Readonly<{
  ids: readonly string[];
  label: string;
  status: RunStatusValue;
  partialReason: string | null;
  replicas: readonly Readonly<{ status: RunStatusValue; round: number; partialReason?: string }>[];
  letter: string;
  hasReport: boolean;
  error: boolean;
}>;

const SPECS: readonly Spec[] = [
  {
    ids: ["fx-grp-running", "fx-grp-219"],
    label: "$219",
    status: "running",
    partialReason: null,
    replicas: [{ status: "completed", round: 16 }, { status: "running", round: 10 }, { status: "running", round: 9 }],
    letter: "B",
    hasReport: false,
    error: false,
  },
  {
    ids: ["fx-grp-partial"],
    label: "$219 capped",
    status: "completed_partial",
    partialReason: "cost_cap",
    replicas: [9, 9, 9].map((round) => ({ status: "completed_partial" as const, round, partialReason: "cost_cap" })),
    letter: "B",
    hasReport: false,
    error: false,
  },
  {
    ids: ["fx-grp-failed"],
    label: "$149 cut",
    status: "failed",
    partialReason: null,
    replicas: [{ status: "completed", round: 16 }, { status: "failed", round: 6 }, { status: "completed", round: 16 }],
    letter: "C",
    hasReport: false,
    error: true,
  },
  {
    ids: ["fx-grp-done", "fx-grp-199", "fx-grp-239"],
    label: "$199",
    status: "completed",
    partialReason: null,
    replicas: [16, 16, 16].map((round) => ({ status: "completed" as const, round })),
    letter: "A",
    hasReport: true,
    error: false,
  },
];

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const rise = (round: number, tau: number): number => 1 - Math.exp(-round / tau);
const round3 = (value: number): number => Math.round(value * 1000) / 1000;

function median(key: string, round: number, shift: number): number | null {
  switch (key) {
    case "awarenessRate":
      return clamp01(0.08 + 0.62 * rise(round, 5) + shift);
    case "sentimentMean":
      return Math.max(-1, Math.min(1, 0.02 + 0.22 * rise(round, 6) + shift));
    case "intentMean":
      return clamp01(0.1 + 0.2 * rise(round, 6) + shift * 0.6);
    case "shareOfVoice.subject":
      return clamp01(0.18 + 0.22 * rise(round, 7) + shift * 0.4);
    case "negShare":
      return clamp01(0.2 - 0.06 * rise(round, 6) - shift * 0.3);
    case "eiIndex":
      return -0.1 + 0.25 * rise(round, 6);
    case "engagementGini":
      return clamp01(0.4 + 0.15 * rise(round, 5));
    case "sentimentSd":
      return 0.2 + 0.18 * rise(round, 5);
    case "virality":
      return 0.8 + 1.4 * rise(round, 6);
    case "intentTop2Box":
      return clamp01(0.06 + 0.12 * rise(round, 6) + shift * 0.4);
    default:
      return null;
  }
}

function band(key: string, round: number, shift: number, n: number) {
  const m = median(key, round, shift);
  if (m === null) return { median: null, p10: null, p90: null, n: 0 };
  const spread = 0.015 + 0.01 * Math.min(round, 8);
  const hasBand = n >= 2;
  return { median: round3(m), p10: hasBand ? round3(m - spread) : null, p90: hasBand ? round3(m + spread) : null, n };
}

function aggregateFor(upTo: number, replicasUsed: number, rounds: readonly RoundWindowDto[]): GroupAggregate | null {
  if (upTo < 1) return null;
  const list = Array.from({ length: upTo }, (_, i) => i + 1);
  return {
    replicasUsed,
    replicaIds: [],
    byRound: list.map((round) => ({
      round,
      simDay: Math.floor(((rounds[round - 1]?.startMinute ?? 0) + ROUND_HOURS * 60) / 1440) + 1,
      n: replicasUsed,
      metrics: Object.fromEntries(SCALAR_METRIC_KEYS.map((key) => [key, band(key, round, 0, replicasUsed)])) as GroupAggregate["byRound"][number]["metrics"],
    })),
    bySegment: Object.fromEntries(
      SEGMENTS.map((segment) => [
        segment.id,
        list.map((round) => ({
          round,
          n: replicasUsed,
          metrics: Object.fromEntries(
            SEGMENT_METRIC_KEYS.map((key) => [key, band(key, round, SEGMENT_SHIFT[segment.id] ?? 0, replicasUsed)]),
          ) as GroupAggregate["bySegment"][string][number]["metrics"],
        })),
      ]),
    ),
    final: Object.fromEntries(SCALAR_METRIC_KEYS.map((key) => [key, band(key, upTo, 0, replicasUsed)])) as GroupAggregate["final"],
    computedAt: NOW,
  };
}

function progressOf(spec: Spec["replicas"][number], index: number): RunProgress {
  const running = spec.status === "running";
  return {
    version: 10 + index,
    phase: running ? "turns" : spec.status === "failed" ? "failed" : "done",
    round: spec.round,
    totalRounds: TOTAL_ROUNDS,
    batch: running ? 2 : 0,
    totalBatches: running ? 3 : 0,
    stepsDone: spec.round * 4,
    stepsPlanned: TOTAL_ROUNDS * 4,
    simLabel: formatRoundLabel(FIRST_START + spec.round * ROUND_HOURS * 60, ROUND_HOURS),
    activeAgents: running ? 24 : 0,
    llmCalls: spec.round * 28,
    costSoFarUsd: Math.round(spec.round * 0.012 * 100) / 100,
    projectedCostUsd: 0.2,
    etaSeconds: running ? (TOTAL_ROUNDS - spec.round) * 22 : null,
    lastStepMs: 1200,
    startedAt: "2026-10-18T14:01:00.000Z",
    updatedAt: NOW,
    message: running ? "Agents are posting" : "",
  };
}

function runsOf(spec: Spec, key: string): RunSummaryDto[] {
  return spec.replicas.map((replica, index) => ({
    id: `${key}-run-${index}`,
    replicaIndex: index,
    seed: 1000 + index,
    status: replica.status,
    partialReason: replica.partialReason ?? null,
    currentRound: replica.round,
    totalRounds: TOTAL_ROUNDS,
    progress: progressOf(replica, index),
    costUsd: Math.round(replica.round * 0.012 * 100) / 100,
  }));
}

function hist(round: number): number[] {
  const lean = Math.min(0.3, round * 0.02);
  const raw = [0.12 - lean / 3, 0.2 - lean / 3, 0.36 - lean / 3, 0.22 + lean / 2, 0.1 + lean / 2];
  const total = raw.reduce((sum, value) => sum + value, 0);
  return raw.map((value) => round3(value / total));
}

function replicaRoundsOf(runs: readonly RunSummaryDto[]): ReplicaRounds[] {
  return runs.map((run) => ({
    runId: run.id,
    replicaIndex: run.replicaIndex,
    rounds: Array.from({ length: run.currentRound }, (_, i) => {
      const shift = (run.replicaIndex - 1) * 0.015;
      return {
        round: i + 1,
        values: Object.fromEntries(["awarenessRate", "sentimentMean", "intentMean", "shareOfVoice.subject"].map((key) => [key, median(key, i + 1, shift)])),
      };
    }),
  }));
}

const specFor = (groupId: string): { spec: Spec; key: string } | null => {
  const spec = SPECS.find((candidate) => candidate.ids.includes(groupId));
  return spec ? { spec, key: groupId } : null;
};

/** The run page's data for a fixture group id, or null; `replica` is clamped to the group's replicas. */
export function runPageFixture(groupId: string, replica: number): RunPageData | null {
  const found = specFor(groupId);
  if (!found) return null;
  const { spec, key } = found;
  const rounds: RoundWindowDto[] = Array.from({ length: TOTAL_ROUNDS }, (_, i) => ({
    round: i + 1,
    startMinute: FIRST_START + i * ROUND_HOURS * 60,
    hours: ROUND_HOURS,
  }));
  const runs = runsOf(spec, key);
  const frontier = Math.min(...runs.filter((run) => run.status !== "failed").map((run) => run.currentRound));
  const usable = runs.filter((run) => run.status !== "failed").length;
  const events: RunEventDto[] = FIXTURE_EVENT_ROUNDS.map((round, i) => ({
    id: `fx-evt-${round}`,
    title: EVENT_TITLES[i] ?? "Event",
    round,
    simMinute: rounds[round - 1]?.startMinute ?? 0,
  }));
  const selectedIndex = Math.min(Math.max(0, Math.trunc(replica) || 0), runs.length - 1);
  const run = runs[selectedIndex] ?? runs[0];
  if (!run) return null;
  const all = fixturePosts(run.id, rounds, run.currentRound, events).toSorted((a, b) => b.seq - a.seq);
  const stoppedRound = spec.partialReason ? frontier : 0;
  const logs = fixtureLogs(run.id, run.currentRound, spec.error);
  const sentimentHist: SentimentHistRow[] = Array.from({ length: run.currentRound }, (_, i) => ({ round: i + 1, hist: hist(i + 1) }));
  return {
    status: {
      runGroup: {
        id: groupId,
        scenarioId: "fx-scn-launch",
        worldId: "fx-wld-2",
        label: spec.label,
        status: spec.status,
        partialReason: spec.partialReason,
        costUsd: Math.round(runs.reduce((sum, r) => sum + r.costUsd, 0) * 100) / 100,
        maxGroupCostUsd: 1.5,
        stoppedAfter: stoppedRound > 0 ? formatRoundLabel(rounds[stoppedRound - 1]?.startMinute ?? 0, ROUND_HOURS) : null,
      },
      runs,
      events,
      aggregate: aggregateFor(frontier, usable, rounds),
      reports: spec.hasReport
        ? [{ id: "fx-rep-memo", template: "launch_pricing_memo", status: "ready", title: "Launch & pricing memo", runGroupIds: [groupId], createdAt: NOW }]
        : [],
      rounds,
    },
    scenario: {
      id: "fx-scn-launch",
      title: "How will pickleball players react to the Kestrel Apex Foam at $219?",
      question: "How will the pickleball community react to our new paddle at $219?",
      templateLabel: "Launch & pricing",
      subjectName: "Kestrel Apex Foam",
    },
    letter: spec.letter,
    segments: SEGMENTS,
    agents: AGENTS,
    selected: { run: { id: run.id, runGroupId: groupId, replicaIndex: run.replicaIndex, status: run.status, progress: run.progress }, logs: { items: logs, lastSeq: logs.length } },
    posts: { items: all.slice(0, PAGE_SIZE), nextCursor: all.length > PAGE_SIZE ? "fx-cursor" : null },
    replicaRounds: replicaRoundsOf(runs),
    sentimentHist,
    sharesOfVoice: { "Kestrel Apex Foam": 0.34, "Rival Pro X": 0.27, "Other brands": 0.39 },
  };
}
