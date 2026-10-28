import { buildChartTables } from "@/lib/engine";
import {
  GgResultSchema,
  PsmResultSchema,
  type EvidencePack,
  type GgResult,
  type PsmResult,
} from "@/lib/engine/schemas";

/**
 * The R23 `series` payload (addendum G14 and "UI T4.4 + T4.5"): every table a ChartSpec may reference, in the
 * shape `features/reports/chart-data.ts` (`ChartSources`) reads, so a report renders with no further request.
 * Keys come from the engine's `buildChartTables`; a spec's first series key finds its table.
 */
export type SeriesEntryDto = EvidencePack["series"][string];
export type LiftRowDto = EvidencePack["lifts"][number];
export type DistributionRowDto = {
  readonly id: string;
  readonly label: string;
  /** Five ordered bins as shares that sum to 1. */
  readonly hist: readonly number[];
  readonly n: number;
};
export type PsmTableDto = {
  readonly n: number;
  readonly curves: PsmResult["curves"];
  readonly pmc: number | null;
  readonly opp: number | null;
  readonly ipp: number | null;
  readonly pme: number | null;
};
export type GgTableDto = {
  readonly n: number;
  readonly ladder: readonly number[];
  readonly demand: readonly number[];
  readonly revenueMaxPrice: number | null;
};
export type SovTableDto = { readonly subject: string; readonly shares: Readonly<Record<string, number>> };
export type ChartSourcesDto = {
  readonly series: Readonly<Record<string, SeriesEntryDto>>;
  readonly lifts: readonly LiftRowDto[];
  readonly hist: Readonly<Record<string, readonly DistributionRowDto[]>>;
  readonly sov: Readonly<Record<string, SovTableDto>>;
  readonly psm: Readonly<Record<string, PsmTableDto>>;
  readonly gg: Readonly<Record<string, GgTableDto>>;
};

const BINS = 5;
const PSM_CURVES = ["tooCheap", "bargain", "gettingExpensive", "tooExpensive"] as const;
const GG_CURVES = ["demand", "revenue"] as const;
const roundLabel = (round: number): string => `R${String(round).padStart(2, "0")}`;
const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

/** Per-round distribution rows of one `hist:<letter>:<scale>` table, from the binned series `<letter>:hist:<scale>:<bin>`. */
function histRows(pack: EvidencePack, letter: string, scale: string): DistributionRowDto[] {
  const bins = Array.from({ length: BINS }, (_, bin) => pack.series[`${letter}:hist:${scale}:${bin}`]);
  const rounds = [...new Set(bins.flatMap((entry) => entry?.points.map((p) => p.round) ?? []))].toSorted(
    (a, b) => a - b,
  );
  return rounds.map((round) => {
    const points = bins.map((entry) => entry?.points.find((p) => p.round === round));
    const raw = points.map((p) => p?.median ?? 0);
    const total = sum(raw);
    return {
      id: `r${round}`,
      label: roundLabel(round),
      hist: total > 0 ? raw.map((value) => value / total) : raw,
      n: Math.max(0, ...points.map((p) => p?.n ?? 0)),
    };
  });
}

function sovTable(
  tables: ReturnType<typeof buildChartTables>,
  key: string,
  subject: string,
): SovTableDto | null {
  const table = tables[key];
  if (!table) return null;
  const entries = table.points.map((point) => [String(point.x), point.median ?? 0] as const);
  return { subject, shares: Object.fromEntries(entries) };
}

function psmTable(result: PsmResult): PsmTableDto {
  const { n, curves, pmc, opp, ipp, pme } = result;
  return { n, curves, pmc, opp, ipp, pme };
}

function ggTable(result: GgResult): GgTableDto {
  const { n, ladder, demand, revenueMaxPrice } = result;
  return { n, ladder, demand, revenueMaxPrice };
}

/** Registers one panel table under the bare key and every curve key the engine's chart specs may use. */
function panelTables(pack: EvidencePack): Pick<ChartSourcesDto, "psm" | "gg"> {
  const psm: Record<string, PsmTableDto> = {};
  const gg: Record<string, GgTableDto> = {};
  for (const panel of pack.panels) {
    const psmResult = PsmResultSchema.safeParse(panel.psm);
    if (psmResult.success) {
      const table = psmTable(psmResult.data);
      for (const key of [`psm:${panel.ref}`, ...PSM_CURVES.map((c) => `psm:${panel.ref}:${c}`)]) {
        psm[key] = table;
      }
    }
    const ggResult = GgResultSchema.safeParse(panel.gaborGranger);
    if (ggResult.success) {
      const table = ggTable(ggResult.data);
      for (const key of [`gg:${panel.ref}`, ...GG_CURVES.map((c) => `gg:${panel.ref}:${c}`)]) {
        gg[key] = table;
      }
    }
  }
  return { psm, gg };
}

export function buildChartSources(pack: EvidencePack): ChartSourcesDto {
  const tables = buildChartTables(pack);
  const subject = pack.scenario.subject.name;
  const hist: Record<string, DistributionRowDto[]> = {};
  const sov: Record<string, SovTableDto> = {};
  for (const key of Object.keys(tables)) {
    const [kind, letter, scale] = key.split(":");
    if (kind === "hist" && letter && scale) hist[key] = histRows(pack, letter, scale);
    if (kind === "sov") {
      const table = sovTable(tables, key, subject);
      if (table) sov[key] = table;
    }
  }
  return { series: pack.series, lifts: pack.lifts, hist, sov, ...panelTables(pack) };
}
