import { formatBandRange, formatValue, type ValueUnit } from "@/components/charts/axis";
import { formatDate, formatUsd } from "@/lib/utils/format";

export type SectionStatus = "pending" | "writing" | "ok" | "failed";
export type OutlinePart = "section" | "compliance" | "pivot";
export type OutlineEntry = Readonly<{
  anchor: string;
  sectionId: string;
  part: OutlinePart;
  number: number;
  title: string;
  status: SectionStatus;
}>;
export type VerdictValue = "go" | "conditional_go" | "limited_release" | "no_go";
type SectionLike = Readonly<{ id: string; title: string; status: SectionStatus }>;
type VerdictLike = Readonly<{
  value: VerdictValue;
  ruleValue: VerdictValue;
  ceilingApplied: boolean;
  override: Readonly<{ from: VerdictValue; to: VerdictValue; reason: string }> | null;
  conditions: readonly Readonly<{ text: string; kind: string; owner: string | null }>[];
}>;
type PredictionLike = Readonly<{
  metric: string;
  label: string;
  letter: string;
  median: number | null;
  p10: number | null;
  p90: number | null;
  n: number;
  unit: ValueUnit;
  confidence: number;
  confidenceWord: string;
  basis: string;
  evidenceGrade: string;
}>;

const MEMO_ORDER: readonly (readonly [string, OutlinePart])[] = [
  ["verdict", "section"],
  ["executive-summary", "section"],
  ["predictions", "section"],
  ["timeline", "section"],
  ["segments", "section"],
  ["price-value", "section"],
  ["narratives", "section"],
  ["competitive", "section"],
  ["risks", "section"],
  ["risks", "compliance"],
  ["recommendations", "section"],
  ["verdict", "pivot"],
  ["comparison", "section"],
  ["methodology", "section"],
];
const DERIVED_TITLE = {
  compliance: "Compliance and certification gate",
  pivot: "Confidence: what would change our mind",
} as const;

/** UI §11.4 memo order with two derived entries (PD-34); other templates keep the engine's order (EN §17.2). */
export function reportOutline(template: string, sections: readonly SectionLike[]): OutlineEntry[] {
  const byId = new Map(sections.map((section) => [section.id, section]));
  const listed = new Set(MEMO_ORDER.map(([id]) => id));
  const extra = sections.filter((section) => !listed.has(section.id)).map((section) => [section.id, "section"] as const);
  const order = template === "launch_pricing_memo" ? [...MEMO_ORDER, ...extra] : sections.map((section) => [section.id, "section"] as const);
  const present = order.flatMap(([id, part]) => {
    const section = byId.get(id);
    return section ? [{ section, part }] : [];
  });
  return present.map(({ section, part }, index) => ({
    anchor: part === "section" ? `s-${section.id}` : `s-${section.id}-${part}`,
    sectionId: section.id,
    part,
    number: index + 1,
    title: part === "section" ? section.title : DERIVED_TITLE[part],
    status: section.status,
  }));
}

export const VERDICT_SCALE: Readonly<
  Record<VerdictValue, Readonly<{ label: string; dots: 1 | 2 | 3 | 4; tone: "ink" | "warning" | "destructive" }>>
> = {
  go: { label: "Go", dots: 4, tone: "ink" },
  conditional_go: { label: "Conditional go", dots: 3, tone: "warning" },
  limited_release: { label: "Limited release", dots: 2, tone: "warning" },
  no_go: { label: "No-go", dots: 1, tone: "destructive" },
};
export const CEILING_LINE = "Ceiling: synthetic evidence only (E4). Go needs human evidence graded E1–E3 and no open compliance condition.";
const labelOf = (value: VerdictValue): string => VERDICT_SCALE[value].label;

/** The ceiling line always shows (MVP evidence is E4); downgrades and overrides also go to the audit rail. */
export function verdictView(verdict: VerdictLike) {
  const ceiling = verdict.ceilingApplied ? [`${labelOf(verdict.ruleValue)} → ${labelOf("conditional_go")} (E4 ceiling)`] : [];
  const override = verdict.override ? [`${labelOf(verdict.override.from)} → ${labelOf(verdict.override.to)} (writer: ${verdict.override.reason})`] : [];
  return {
    ...VERDICT_SCALE[verdict.value],
    ceiling: CEILING_LINE,
    changes: [...ceiling, ...override],
    conditions: verdict.conditions.map((condition, index) => ({
      number: index + 1,
      text: condition.text,
      owner: condition.owner ?? "Owner not set",
      gating: condition.kind === "compliance",
    })),
  };
}

const BAR_DOMAIN: Partial<Record<ValueUnit, readonly [number, number]>> = { share: [0, 1], score: [-1, 1] };
const fraction = ([min, max]: readonly [number, number], value: number): number => Math.min(1, Math.max(0, (value - min) / (max - min)));
const CONFIDENCE_DIGITS = 2;

export function predictionRow(prediction: PredictionLike) {
  const { unit, median, p10, p90 } = prediction;
  const domain = BAR_DOMAIN[unit];
  const bounds = p10 !== null && p90 !== null ? ([p10, p90] as const) : null;
  return {
    key: `${prediction.letter}:${prediction.metric}`,
    label: prediction.label,
    median: formatValue(unit, median),
    band: bounds ? formatBandRange(unit, bounds[0], bounds[1]) : "no band (1 replica)",
    bar:
      domain && median !== null
        ? { median: fraction(domain, median), low: bounds ? fraction(domain, bounds[0]) : null, high: bounds ? fraction(domain, bounds[1]) : null }
        : null,
    confidence: `${prediction.confidenceWord} · ${prediction.confidence.toFixed(CONFIDENCE_DIGITS)}`,
    isLow: prediction.confidenceWord === "Low",
    basis: prediction.basis,
    grade: prediction.evidenceGrade,
  };
}

/** G5: conditions carry only `{ text, open }`; open rows are gating and sort first. */
export function complianceRows(conditions: readonly Readonly<{ text: string; open: boolean }>[]) {
  return conditions
    .map((condition) => ({ text: condition.text, status: condition.open ? "Open" : "Met", gating: condition.open, source: "—" }))
    .toSorted((a, b) => Number(b.gating) - Number(a.gating));
}

const RISK_SCALES = {
  probability: ["low", "medium", "high"],
  impact: ["low", "medium", "high", "severe"],
  proximity: ["later", "near", "immediate"],
  recoverability: ["easy", "moderate", "hard"],
} as const;

export function riskMeter(scale: keyof typeof RISK_SCALES, value: string): Readonly<{ filled: number; of: number; label: string }> {
  const levels: readonly string[] = RISK_SCALES[scale];
  return { filled: levels.indexOf(value) + 1, of: levels.length, label: value };
}

type BylineInput = Readonly<{ agents: number; days: number; runs: number; costUsd: number; createdAt: string; timeZone?: string }>;

export function bylineOf({ agents, days, runs, costUsd, createdAt, timeZone }: BylineInput): string {
  return `${agents} agents · ${days} ${days === 1 ? "day" : "days"} · ${runs} ${runs === 1 ? "run" : "runs"} · ${formatUsd(costUsd)} · ${formatDate(createdAt, timeZone)}`;
}
