import { describe, expect, it } from "vitest";

import {
  frontier,
  groupHeadline,
  isTerminalGroup,
  roundAnnouncement,
  segmentTrajectories,
  toMetricTile,
  toReplicaLanes,
  toTimeline,
  trajectoryFromAggregate,
  TILE_METRICS,
  xForRound,
} from "./view-models";

const TIMELINE = toTimeline([
  { round: 1, startMinute: 540, hours: 6 },
  { round: 2, startMinute: 900, hours: 6 },
  { round: 3, startMinute: 1260, hours: 6 },
]);
const run = (replicaIndex: number, status: string, currentRound: number, partialReason: string | null = null) =>
  ({ id: `r${replicaIndex}`, replicaIndex, status, partialReason, currentRound, totalRounds: 3 }) as Parameters<typeof toReplicaLanes>[0][number];

describe("replica lanes (UI §11.3)", () => {
  it("fills done cells, marks the round in progress and describes the lane end", () => {
    const [done, running, queued] = toReplicaLanes([run(0, "completed", 3), run(1, "running", 1), run(2, "queued", 0)], TIMELINE);

    expect(done?.cells).toEqual(["done", "done", "done"]);
    expect(done?.endText).toBe("completed");
    expect(running?.cells).toEqual(["done", "current", "upcoming"]);
    expect(running?.endText).toBe("R02 · Day 1 · afternoon");
    expect(queued?.endText).toBe("waits for a free slot");
  });

  it("names the partial reason", () => {
    expect(toReplicaLanes([run(0, "completed_partial", 2, "cost_cap")], TIMELINE)[0]?.endText).toBe("cost cap");
  });
});

describe("group headline (FR-RUN-16)", () => {
  it.each([
    [["completed", "running", "running"], "1 of 3 replicas completed"],
    [["completed", "completed", "failed"], "2 of 3 completed, 1 failed"],
    [["completed"], "1 of 1 replica completed"],
  ])("reads %o as %s", (statuses, text) => {
    expect(groupHeadline(statuses.map((status) => ({ status })))).toBe(text);
  });
});

describe("frontier and terminal states", () => {
  it("ignores failed replicas", () => {
    expect(frontier([run(0, "running", 5), run(1, "running", 3), run(2, "failed", 1)])).toBe(3);
  });

  it("knows terminal group statuses", () => {
    expect(["completed", "failed", "cancelled", "completed_partial"].every(isTerminalGroup)).toBe(true);
    expect(isTerminalGroup("running")).toBe(false);
  });
});

describe("timeline x positions (UI §11.2)", () => {
  it("puts round 0 at the start and round r at its end", () => {
    expect([xForRound(0, TIMELINE), xForRound(1, TIMELINE), xForRound(3, TIMELINE)]).toEqual([540, 900, 1620]);
  });
});

describe("metric tiles (UI §11.3: median + band, n stated, no band when n < 2)", () => {
  const band = (median: number, p10: number | null, p90: number | null, n: number) => ({ median, p10, p90, n });
  const aggregate = (n: number) => ({
    byRound: [
      { round: 1, metrics: { awarenessRate: band(0.35, 0.3, 0.4, n) } },
      { round: 2, metrics: { awarenessRate: band(0.41, n >= 2 ? 0.36 : null, n >= 2 ? 0.47 : null, n) } },
    ],
  });
  const awareness = TILE_METRICS[0];
  if (!awareness) throw new Error("tile metrics");

  it("shows the median, the band, the change since the previous round and the base", () => {
    expect(toMetricTile(aggregate(3), awareness, 80)).toMatchObject({
      value: "41%",
      band: "36–47%",
      delta: { text: "▲ 6 pts", tone: "positive" },
      base: "n = 3 · 80 agents",
    });
  });

  it("drops the band for one replica", () => {
    expect(toMetricTile(aggregate(1), awareness, 80)).toMatchObject({ band: null, base: "1 replica: no band" });
  });

  it("is empty before Day 1", () => {
    expect(toMetricTile({ byRound: [] }, awareness, 80).value).toBeNull();
  });
});

describe("trajectories", () => {
  const agg = {
    byRound: [
      { round: 1, metrics: { awarenessRate: { median: 0.3, p10: 0.2, p90: 0.4, n: 3 } } },
      { round: 2, metrics: { awarenessRate: { median: null, p10: null, p90: null, n: 0 } } },
    ],
    bySegment: { club: [{ round: 1, metrics: { awarenessRate: { median: 0.5, p10: 0.4, p90: 0.6, n: 3 } } }] },
  };

  it("places points at round ends and skips empty rounds", () => {
    const line = trajectoryFromAggregate(agg, "awarenessRate", TIMELINE, { id: "all", label: "All", color: "x" });

    expect(line.points).toHaveLength(1);
    expect(line.points[0]).toMatchObject({ x: 900, median: 0.3, band: [0.2, 0.4] });
  });

  it("builds one line per segment", () => {
    const [club] = segmentTrajectories(agg, "awarenessRate", TIMELINE, [{ id: "club", name: "Club", colorSlot: 1 }]);

    expect(club?.points[0]?.median).toBe(0.5);
  });
});

describe("roundAnnouncement (UI §9.2: once per completed round)", () => {
  it("names the round and the headline metric", () => {
    expect(roundAnnouncement(2, TIMELINE, "41%")).toBe("Day 1 · afternoon complete. Awareness 41%.");
  });
});
