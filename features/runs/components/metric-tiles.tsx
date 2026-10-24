import { MetricTile } from "@/components/charts/metric-tile";

import { toMetricTile, TILE_METRICS, type AggregateLike } from "../view-models";

/** Four headline tiles (median, band, change since the previous round, n); each scrolls to its figure. */
export function MetricTiles({ aggregate, agents }: { readonly aggregate: AggregateLike | null; readonly agents: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {TILE_METRICS.map((metric) => (
        <MetricTile key={metric.key} {...toMetricTile(aggregate, metric, agents)} />
      ))}
    </div>
  );
}
