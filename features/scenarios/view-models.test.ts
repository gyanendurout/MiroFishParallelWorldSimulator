import { describe, expect, it } from "vitest";

import type { ScenarioSummaryDto } from "@/lib/engine/schemas/dto";
import { dashboardFixture } from "./fixtures";
import { dashboardStats, orderDashboard, scenarioPill, toScenarioCardModel } from "./view-models";

const NOW = Date.parse("2026-10-18T14:32:00Z");
const summary = (overrides: Partial<ScenarioSummaryDto>): ScenarioSummaryDto => ({
  id: "s1",
  title: "Paddle at $219",
  question: "How will the pickleball community react to our new paddle at $219?",
  template: "launch_pricing",
  status: "ready",
  costUsd: 1.96,
  totalCostUsd: 1.96,
  runGroupCount: 0,
  lastRunAt: null,
  worldStatus: null,
  updatedAt: "2026-10-18T14:20:00Z",
  lastRunGroup: null,
  exampleKey: null,
  ...overrides,
});
const group = (status: NonNullable<ScenarioSummaryDto["lastRunGroup"]>["status"]) => ({
  id: "g1",
  label: "$219",
  status,
  completedAt: null,
});
const card = (overrides: Partial<ScenarioSummaryDto>) =>
  toScenarioCardModel(summary(overrides), { now: NOW, templateLabel: "Launch & pricing" });

describe("scenarioPill", () => {
  it.each([
    [{ status: "draft" }, "draft"],
    [{ status: "ingesting" }, "mapping"],
    [{ status: "failed" }, "failed"],
    [{ status: "ready" }, "ready"],
    [{ status: "ready", lastRunGroup: group("running") }, "running"],
    [{ status: "ready", lastRunGroup: group("completed_partial") }, "partial"],
    [{ status: "ready", lastRunGroup: group("completed") }, "complete"],
  ] as const)("maps %o to %s", (overrides, pill) => {
    expect(scenarioPill(summary(overrides as Partial<ScenarioSummaryDto>)).status).toBe(pill);
  });

  it("labels a scenario without runs Ready (PD-26)", () => {
    expect(scenarioPill(summary({}))).toEqual({ status: "ready", label: "Ready" });
  });
});

describe("orderDashboard (UI §6.1: the running or most recent scenario is featured)", () => {
  it("features a running scenario even when it is not the newest", () => {
    const newest = summary({ id: "new", updatedAt: "2026-10-18T14:30:00Z" });
    const running = summary({
      id: "run",
      updatedAt: "2026-10-17T09:00:00Z",
      lastRunGroup: group("running"),
    });

    const { featured, others } = orderDashboard([newest, running]);

    expect(featured?.id).toBe("run");
    expect(others.map((s) => s.id)).toEqual(["new"]);
  });

  it("features the most recent scenario otherwise", () => {
    const older = summary({ id: "a", updatedAt: "2026-10-01T00:00:00Z" });

    expect(orderDashboard([older, summary({ id: "b" })]).featured?.id).toBe("b");
  });

  it("features nothing when there are no scenarios", () => {
    expect(orderDashboard([])).toEqual({ featured: null, others: [] });
  });
});

describe("toScenarioCardModel", () => {
  it("sends drafts back to the wizard", () => {
    const model = card({ status: "draft" });

    expect(model.href).toBe("/scenarios/new?draft=s1&step=2");
    expect(model.footer).toBe("Draft · Continue setup");
  });

  it("links other scenarios to the hub with last activity", () => {
    const model = card({});

    expect(model.href).toBe("/scenarios/s1");
    expect(model.footer).toBe("12 min ago");
    expect(model.footerTone).toBe("muted");
  });

  it("offers Resume when the last run failed", () => {
    const model = card({ lastRunGroup: group("failed") });

    expect(model.footer).toBe("Run $219 failed · Resume");
    expect(model.footerTone).toBe("destructive");
  });

  it("marks examples", () => {
    expect(card({ exampleKey: "ex1-paddle" }).isExample).toBe(true);
  });
});

describe("dashboardStats", () => {
  it("counts scenarios and total cost", () => {
    expect(dashboardStats([summary({ costUsd: 1.5 }), summary({ id: "s2", costUsd: 3.9 })])).toBe(
      "2 scenarios · $5.40 total",
    );
    expect(dashboardStats([summary({})])).toBe("1 scenario · $1.96 total");
  });
});

describe("dashboardFixture", () => {
  it("uses fx- ids only (PD-16) and covers running, complete, draft and failed", () => {
    expect(dashboardFixture.every((s) => s.id.startsWith("fx-"))).toBe(true);
    expect(dashboardFixture.map((s) => scenarioPill(s).status).sort()).toEqual(
      ["complete", "draft", "failed", "running"].sort(),
    );
  });
});
