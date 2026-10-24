import type { RankedBar } from "@/components/charts/bars-model";
import type { TableColumn, TableRow } from "@/components/shared/table-format";
import { formatPercent } from "@/lib/utils/format";

type Stats = Readonly<{
  n: number;
  mean: number | null;
  top2Box: number | null;
  distribution: Readonly<Record<string, number>>;
}>;
type ResultLike = Readonly<{ overall: Stats; bySegment: Readonly<Record<string, Stats>> }>;
type SegmentInfo = Readonly<{ id: string; name: string }>;
export type ResultScope = "all" | "segment";

const PSM_MIN_N = 30;
const PERCENT = 100;
const NPS_PROMOTER_FROM = 9;
const NPS_DETRACTOR_TO = 6;

function scopes(result: ResultLike, segments: readonly SegmentInfo[], scope: ResultScope) {
  if (scope === "all") return [{ id: "all", label: "All agents", stats: result.overall }];
  return segments.flatMap((segment) => {
    const stats = result.bySegment[segment.id];
    return stats ? [{ id: segment.id, label: segment.name, stats }] : [];
  });
}

/** DistributionChart rows: shares of each scale value in order (5-point scales use the diverging chart). */
export function scaleRows(
  result: ResultLike,
  scale: Readonly<{ min: number; max: number }>,
  segments: readonly SegmentInfo[],
  scope: ResultScope,
) {
  const values = Array.from({ length: scale.max - scale.min + 1 }, (_, index) =>
    String(scale.min + index),
  );
  return scopes(result, segments, scope).map(({ id, label, stats }) => ({
    id,
    label,
    n: stats.n,
    hist: values.map((value) => stats.distribution[value] ?? 0),
  }));
}

export function yesNoRows(result: ResultLike, segments: readonly SegmentInfo[], scope: ResultScope) {
  return scopes(result, segments, scope).map(({ id, label, stats }) => ({
    id,
    label,
    n: stats.n,
    yes: stats.distribution.yes ?? stats.distribution["1"] ?? 0,
    no: stats.distribution.no ?? stats.distribution["0"] ?? 0,
  }));
}

/** Choice → one series sorted by share (UI §5.7); colour is not rank (tone "single"). */
export function choiceBars(stats: Stats, options: readonly string[]): RankedBar[] {
  return options
    .map((option) => ({
      id: option,
      label: option,
      value: stats.distribution[option] ?? 0,
      tone: "single" as const,
    }))
    .toSorted((a, b) => b.value - a.value);
}

/** 0–10 scales: share of 9–10 minus share of 0–6, × 100. */
export function npsScore(distribution: Readonly<Record<string, number>>): number {
  const share = (from: number, to: number) =>
    Object.entries(distribution).reduce(
      (sum, [value, part]) => (Number(value) >= from && Number(value) <= to ? sum + part : sum),
      0,
    );
  return Math.round((share(NPS_PROMOTER_FROM, 10) - share(0, NPS_DETRACTOR_TO)) * PERCENT);
}

export function summaryLine(stats: Stats): string {
  const mean = stats.mean === null ? "" : ` · mean ${stats.mean.toFixed(1)}`;
  const top2 = stats.top2Box === null ? "" : ` · top-2 box ${formatPercent(stats.top2Box)}`;
  return `n = ${stats.n}${mean}${top2}`;
}

export function psmSubtitle({ n, excluded }: Readonly<{ n: number; excluded: number }>): string {
  if (n < PSM_MIN_N) return `n = ${n} · too few answers for stable price points`;
  return excluded > 0 ? `n = ${n} · ${excluded} excluded (out of order)` : `n = ${n}`;
}

type PsmRange = Readonly<{ pmc: number | null; pme: number | null }>;

/** "Acceptable range $179–$239", or null when either end could not be computed. */
export function acceptableRange(points: PsmRange, format: (price: number) => string): string | null {
  if (points.pmc === null || points.pme === null) return null;
  return `Acceptable range ${format(points.pmc)}–${format(points.pme)}`;
}

type AnswerLike = Readonly<{
  agentIndex: number;
  segmentId: string | null;
  questionId: string;
  text: string;
  value: number | null;
  values: readonly number[] | null;
  label: string;
}>;
type QuestionLike = Readonly<{ id: string; text: string }>;

export const RESPONSE_COLUMNS: readonly TableColumn[] = [
  { key: "agent", label: "Agent" },
  { key: "segment", label: "Segment" },
  { key: "question", label: "Question" },
  { key: "value", label: "Mapped value" },
  { key: "label", label: "Label" },
  { key: "text", label: "Answer in words" },
];

/** One row per agent × question for the responses table and its CSV (PD-37). */
export function responseRows(
  answers: readonly AnswerLike[],
  questions: readonly QuestionLike[],
  segments: readonly SegmentInfo[],
  agentName: (index: number) => string,
): TableRow[] {
  const names = new Map(segments.map((segment) => [segment.id, segment.name]));
  const prompts = new Map(questions.map((question) => [question.id, question.text]));
  return answers.map((answer) => ({
    agent: agentName(answer.agentIndex),
    segment: answer.segmentId ? (names.get(answer.segmentId) ?? answer.segmentId) : "",
    question: prompts.get(answer.questionId.split("@")[0] ?? answer.questionId) ?? answer.questionId,
    value: answer.values ? answer.values.join(" / ") : (answer.value ?? ""),
    label: answer.label,
    text: answer.text,
  }));
}

export const SUMMARY_COLUMNS: readonly TableColumn[] = [
  { key: "question", label: "Question" },
  { key: "group", label: "Group" },
  { key: "n", label: "n", numeric: true },
  { key: "mean", label: "Mean", numeric: true },
  { key: "top2", label: "Top-2 box", numeric: true },
];

/** Summary CSV rows: raw numbers (PD-42), one per question and group. */
export function summaryRows(
  results: Readonly<Record<string, ResultLike>>,
  questions: readonly QuestionLike[],
  segments: readonly SegmentInfo[],
): TableRow[] {
  return questions.flatMap((question) => {
    const result = results[question.id];
    if (!result) return [];
    return scopes(result, segments, "all")
      .concat(scopes(result, segments, "segment"))
      .map(({ label, stats }) => ({
        question: question.text,
        group: label,
        n: stats.n,
        mean: stats.mean ?? "",
        top2: stats.top2Box ?? "",
      }));
  });
}

type PsmPointsLike = Readonly<{ pmc: number | null; opp: number | null; ipp: number | null; pme: number | null }>;
const PSM_POINTS: readonly Readonly<{ key: keyof PsmPointsLike; name: string; meaning: string }>[] = [
  { key: "pmc", name: "PMC", meaning: "Point of marginal cheapness" },
  { key: "opp", name: "OPP", meaning: "Optimal price point" },
  { key: "ipp", name: "IPP", meaning: "Indifference price point" },
  { key: "pme", name: "PME", meaning: "Point of marginal expensiveness" },
];
export const PSM_POINT_COLUMNS: readonly TableColumn[] = [
  { key: "point", label: "Point" },
  { key: "price", label: "Price", numeric: true, sortKey: "price__sort" },
  { key: "meaning", label: "Meaning" },
];

/** The four PSM points as table rows (UI §11.6); a point the panel could not compute reads "—" and exports empty. */
export function psmPointRows(points: PsmPointsLike, format: (price: number) => string): TableRow[] {
  return PSM_POINTS.map(({ key, name, meaning }) => {
    const price = points[key];
    return {
      point: name,
      price: price === null ? "—" : format(price),
      price__sort: price ?? "",
      meaning,
    };
  });
}
