import { GgResultSchema, PsmResultSchema, SEGMENT_METRIC_KEYS, type ChartContext, type EvidencePack } from "@/lib/engine/schemas";

export type ChartPoint = { readonly x: number | string; readonly median: number | null; readonly p10: number | null; readonly p90: number | null; readonly n: number };
export type ChartTable = { readonly key: string; readonly x: "round" | "bin" | "brand" | "segment" | "variant" | "price"; readonly points: readonly ChartPoint[] };
export type ChartTables = Readonly<Record<string, ChartTable>>;
type Panel = EvidencePack["panels"][number];

const HIST_BINS = { sentiment: ["−1 to −0.6", "−0.6 to −0.2", "−0.2 to 0.2", "0.2 to 0.6", "0.6 to 1"], intent: ["0 to 0.2", "0.2 to 0.4", "0.4 to 0.6", "0.6 to 0.8", "0.8 to 1"] } as const;
const PSM_CURVES = ["tooCheap", "bargain", "gettingExpensive", "tooExpensive"] as const;
const EMPTY = { median: null, p10: null, p90: null, n: 0 } as const;
const last = (s: EvidencePack["series"][string] | undefined): Omit<ChartPoint, "x"> => {
  const p = s?.points.at(-1);
  return p ? { median: p.median, p10: p.p10, p90: p.p90, n: p.n } : EMPTY;
};

function groupTables(pack: EvidencePack): ChartTable[] {
  return pack.groups.flatMap((g): ChartTable[] => {
    const L = g.letter;
    const hist = (scale: "sentiment" | "intent"): ChartTable[] => (pack.series[`${L}:hist:${scale}:0`] ? [{ key: `hist:${L}:${scale}`, x: "bin", points: HIST_BINS[scale].map((x, b) => ({ ...last(pack.series[`${L}:hist:${scale}:${b}`]), x })) }] : []);
    const brands = Object.keys(pack.series).filter((k) => k.startsWith(`${L}:sov:`)).map((k) => k.slice(`${L}:sov:`.length));
    const segments = Object.entries(pack.segmentFinals[L] ?? {});
    return [
      ...hist("sentiment"), ...hist("intent"),
      ...(brands.length > 0 ? [{ key: `sov:${L}`, x: "brand" as const, points: brands.map((b) => ({ ...last(pack.series[`${L}:sov:${b}`]), x: b })) }] : []),
      ...(segments.length > 0 ? SEGMENT_METRIC_KEYS.map((m) => ({ key: `seg:${L}:${m}`, x: "segment" as const, points: segments.map(([seg, bands]) => ({ x: seg, ...bands[m] })) })) : []),
    ];
  });
}

/** One PSM and one Gabor-Granger result per panel (Phase 1 PanelResults): curves keyed `psm:<panel ref>:<curve>`, `gg:<panel ref>:demand|revenue`. */
function panelTables(p: Panel): ChartTable[] {
  const psm = PsmResultSchema.safeParse(p.psm);
  const gg = GgResultSchema.safeParse(p.gaborGranger);
  return [
    ...(psm.success ? PSM_CURVES.map((c) => ({ key: `psm:${p.ref}:${c}`, x: "price" as const, points: psm.data.curves.map((pt) => ({ x: pt.price, median: pt[c], p10: null, p90: null, n: psm.data.n })) })) : []),
    ...(gg.success ? (["demand", "revenue"] as const).map((c) => ({ key: `gg:${p.ref}:${c}`, x: "price" as const, points: gg.data.ladder.map((price, k) => ({ x: price, median: gg.data[c][k] ?? null, p10: null, p90: null, n: gg.data.n })) })) : []),
  ];
}

/** Facade (addendum G14): every table a ChartSpec may reference — series, hist:*, sov:*, seg:*, lift:*, psm:*, gg:* (D24). */
export function buildChartTables(pack: EvidencePack): Record<string, ChartTable> {
  const series = Object.entries(pack.series).map(([key, s]): ChartTable => ({ key, x: "round", points: s.points.map((p) => ({ x: p.round, median: p.median, p10: p.p10, p90: p.p90, n: p.n })) }));
  const metrics = [...new Set(pack.lifts.map((l) => l.metric))];
  const lifts = metrics.map((m): ChartTable => ({ key: `lift:${m}`, x: "variant", points: pack.lifts.filter((l) => l.metric === m).map((l) => ({ x: l.variant, median: l.median, p10: l.p10, p90: l.p90, n: l.n })) }));
  return Object.fromEntries([...series, ...groupTables(pack), ...lifts, ...pack.panels.flatMap(panelTables)].map((t) => [t.key, t]));
}

/** Phase 1's ChartContext for normalizeCharts / normalizeReportSection: the table keys and the code-filled base line. */
export function chartContext(pack: EvidencePack, base: string): ChartContext {
  return { knownSeriesKeys: new Set(Object.keys(buildChartTables(pack))), base };
}
