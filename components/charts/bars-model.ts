import { formatPercent } from "@/lib/utils/format";

export type BarTone = "focus" | "context" | "single" | "faint";
export type RankedBar = Readonly<{ id: string; label: string; value: number; tone: BarTone }>;
export type DistributionRow = Readonly<{
  id: string;
  label: string;
  /** Five ordered bins: strongly negative, negative, neutral, positive, strongly positive (shares, sum 1). */
  hist: readonly number[];
  n: number;
}>;

const UNBRANDED_KEY = "unbranded";
const MAX_DESCRIBED_ROWS = 4;

/** Share-of-voice bars: subject = focus, competitors = context, "Unbranded" faint and always last (UI §5.5). */
export function toShareOfVoiceBars(
  shares: Readonly<Record<string, number>>,
  labels: Readonly<Record<string, string>>,
  subjectKey: string,
): RankedBar[] {
  const bars = Object.entries(shares).map(([id, value]): RankedBar => ({
    id,
    label: labels[id] ?? id,
    value,
    tone: id === subjectKey ? "focus" : id === UNBRANDED_KEY ? "faint" : "context",
  }));
  return bars.toSorted(
    (a, b) => Number(a.tone === "faint") - Number(b.tone === "faint") || b.value - a.value,
  );
}

/**
 * One-sentence summary of a diverging distribution: negative and positive shares per row. Only the first four rows
 * are read out, and the summary says so when there are more (the table view has every row).
 */
export function describeDistribution(rows: readonly DistributionRow[]): string {
  const parts = rows.slice(0, MAX_DESCRIBED_ROWS).map(({ label, hist }) => {
    const [n2 = 0, n1 = 0, , p1 = 0, p2 = 0] = hist;
    return `${label}: ${formatPercent(n2 + n1)} negative, ${formatPercent(p1 + p2)} positive`;
  });
  const scope =
    rows.length > MAX_DESCRIBED_ROWS
      ? `First ${MAX_DESCRIBED_ROWS} of ${rows.length} groups. `
      : "";
  return `${scope}${parts.join("; ")}.`;
}
