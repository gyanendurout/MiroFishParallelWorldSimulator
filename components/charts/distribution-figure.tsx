import { formatPercent } from "@/lib/utils/format";

import { describeDistribution, type DistributionRow } from "./bars-model";
import { ChartFigure, type ChartState } from "./chart-figure";
import {
  DistributionChart,
  distributionHeight,
  SENTIMENT_BINS,
  SENTIMENT_RANGES,
} from "./distribution-chart";
import { VIZ } from "./palette";

type DistributionFigureProps = Readonly<{
  id: string;
  figureLabel?: string;
  title: string;
  subtitle?: string;
  caption?: string;
  source: string;
  rows: readonly DistributionRow[];
  orientation?: "rows" | "columns";
  /** Names for the five bins (default: the sentiment bins with their ranges); e.g. a survey scale's anchors. */
  binLabels?: readonly string[];
  state?: ChartState;
}>;

/** ChartFigure + DistributionChart with the 5-swatch legend (bin ranges), table twin and summary sentence. */
export function DistributionFigure(props: DistributionFigureProps) {
  const { id, title, rows, binLabels } = props;
  const names = binLabels ?? SENTIMENT_BINS;
  const legend = names.map((label, bin) => ({
    id: `${label}-${bin}`,
    label: binLabels ? label : `${label} (${SENTIMENT_RANGES[bin]})`,
    color: VIZ.sentiment[bin] ?? VIZ.other,
    mark: "rect" as const,
  }));
  const columns = [
    { key: "label", label: "Group" },
    ...names.map((label, bin) => ({
      key: `b${bin}`,
      label,
      numeric: true,
      sortKey: `b${bin}__sort`,
    })),
    { key: "n", label: "n", numeric: true },
  ];
  const tableRows = rows.map((row) => ({
    label: row.label,
    n: row.n,
    ...Object.fromEntries(
      row.hist.flatMap((share, bin) => [
        [`b${bin}`, formatPercent(share)],
        [`b${bin}__sort`, share],
      ]),
    ),
  }));
  return (
    <ChartFigure
      id={id}
      figureLabel={props.figureLabel}
      title={title}
      subtitle={props.subtitle}
      caption={props.caption}
      source={props.source}
      legend={legend}
      summary={describeDistribution(rows)}
      table={{ caption: title, columns, rows: tableRows }}
      csvFilename={`${id}.csv`}
      height={distributionHeight(rows.length)}
      state={props.state}
    >
      <DistributionChart rows={rows} orientation={props.orientation} binLabels={binLabels} />
    </ChartFigure>
  );
}
