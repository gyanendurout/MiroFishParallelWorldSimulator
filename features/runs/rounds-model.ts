import type { RoundDto } from "@/lib/engine/schemas/dto";
import { RoundMetricsSchema, type RoundMetrics } from "@/lib/engine/schemas/metrics";

import type { ReplicaRounds, SentimentHistRow } from "./page-data";

type Settled = Readonly<{ round: number; metrics: RoundMetrics }>;

/** Settled rounds whose stored metrics parse (R20 types them loosely; Zod at the boundary). */
function settled(rounds: readonly RoundDto[]): Settled[] {
  return rounds.flatMap((row) => {
    if (row.status !== "settled") return [];
    const parsed = RoundMetricsSchema.safeParse(row.metrics);
    return parsed.success ? [{ round: row.round, metrics: parsed.data }] : [];
  });
}

/** Scalar values the "Show replicas" lines draw, per round of one replica. */
export function toReplicaRounds(
  run: Readonly<{ id: string; replicaIndex: number }>,
  rounds: readonly RoundDto[],
): ReplicaRounds {
  return {
    runId: run.id,
    replicaIndex: run.replicaIndex,
    rounds: settled(rounds).map(({ round, metrics }) => ({
      round,
      values: {
        awarenessRate: metrics.awarenessRate,
        sentimentMean: metrics.sentimentMean,
        intentMean: metrics.intentMean,
        "shareOfVoice.subject": metrics.shareOfVoice.cumulative.subject ?? 0,
      },
    })),
  };
}

export function toSentimentHist(rounds: readonly RoundDto[]): SentimentHistRow[] {
  return settled(rounds).map(({ round, metrics }) => ({ round, hist: metrics.sentimentHist }));
}

/** Latest cumulative shares of voice, with the engine's `subject` key shown under the subject's name. */
export function latestSharesOfVoice(
  rounds: readonly RoundDto[],
  subjectName: string,
): Record<string, number> {
  const latest = settled(rounds).at(-1);
  if (!latest) return {};
  return Object.fromEntries(
    Object.entries(latest.metrics.shareOfVoice.cumulative).map(([key, share]) => [
      key === "subject" ? subjectName : key,
      share,
    ]),
  );
}
