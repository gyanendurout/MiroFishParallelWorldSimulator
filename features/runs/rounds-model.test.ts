import { describe, expect, it } from "vitest";

import type { RoundDto } from "@/lib/engine/schemas/dto";
import { roundMetrics } from "@/tests/helpers/records";

import { latestSharesOfVoice, toReplicaRounds, toSentimentHist } from "./rounds-model";

const row = (round: number, metrics: unknown, status: RoundDto["status"] = "settled"): RoundDto => ({
  round,
  simStartMinute: 0,
  simLabel: "",
  hours: 6,
  status,
  activeCount: 0,
  llmCalls: 0,
  costUsd: 0,
  metrics: metrics as RoundDto["metrics"],
});
const good = (round: number, sentiment: number | null) =>
  roundMetrics({
    round,
    awarenessRate: 0.1 * round,
    sentimentMean: sentiment,
    sentimentHist: [0.1, 0.2, 0.4, 0.2, 0.1],
    shareOfVoice: { round: {}, cumulative: { subject: 0.4, Rival: 0.6 }, mentions: {} },
  });

describe("rounds-model", () => {
  const rounds = [
    row(1, good(1, 0.1)),
    row(2, good(2, null)),
    row(3, null),
    row(4, { bad: true }),
    row(5, good(5, 0), "running"),
  ];

  it("keeps only settled rounds whose stored metrics parse", () => {
    const replica = toReplicaRounds({ id: "r0", replicaIndex: 1 }, rounds);

    expect(replica).toMatchObject({ runId: "r0", replicaIndex: 1 });
    expect(replica.rounds.map((r) => r.round)).toEqual([1, 2]);
  });

  it("reads the four chart keys and keeps a null sentiment as null", () => {
    const values = toReplicaRounds({ id: "r0", replicaIndex: 0 }, rounds).rounds[1]?.values;

    expect(values).toEqual({
      awarenessRate: 0.2,
      sentimentMean: null,
      intentMean: 0.3,
      "shareOfVoice.subject": 0.4,
    });
  });

  it("returns one sentiment histogram per valid round", () => {
    expect(toSentimentHist(rounds)).toEqual([
      { round: 1, hist: [0.1, 0.2, 0.4, 0.2, 0.1] },
      { round: 2, hist: [0.1, 0.2, 0.4, 0.2, 0.1] },
    ]);
  });

  it("names the subject in the latest cumulative shares", () => {
    expect(latestSharesOfVoice(rounds, "Kestrel")).toEqual({ Kestrel: 0.4, Rival: 0.6 });
    expect(latestSharesOfVoice([], "Kestrel")).toEqual({});
  });
});
