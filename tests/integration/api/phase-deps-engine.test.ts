// Characterises the T2.11 facade and job definitions that T3.3 builds on; a failure is escalated to Lane A.
import { describe, expect, it } from "vitest";

import * as engine from "@/lib/engine";
import { cancelGroupJobs, resumeGroupJobs } from "@/lib/jobs/control";
import { dispatchQueuedRuns } from "@/lib/jobs/dispatch";
import { createJobEngine, jobDefinitions } from "@/lib/jobs/functions";

import { setupApiDatabase } from "../helpers/api-db";

setupApiDatabase();
const FACADE = [
  "createEngineContext",
  "repairPopulationSpec",
  "scheduleHours",
  "expandSchedule",
  "defaultRunEvents",
  "estimateRunGroup",
  "estimateRunGroupForSize",
  "computeGroupAggregate",
  "cancelRunGroup",
  "resumeRunGroup",
  "renderReportMarkdown",
  "buildChartTables",
  "resolvePanelAgents",
  "nextPanelOrdinal",
  "estimatePanel",
  "estimatePanelCost",
  "answerInterview",
  "exampleRunGroups",
  "loadExample",
];

describe("Phase 2 facade used by T3.3 (plan section 1.3, addendum G9)", () => {
  it.each(FACADE)("exports %s", (name) => {
    expect(typeof (engine as unknown as Record<string, unknown>)[name]).toBe("function");
  });

  it("exports the chat error text and the six job definitions", () => {
    expect(typeof engine.CHAT_ERROR_TEXT).toBe("string");
    expect(jobDefinitions.map((definition) => definition.trigger).toSorted()).toEqual([
      "interview/panel.requested",
      "report/generate.requested",
      "run/replica.requested",
      "run/start.requested",
      "scenario/extract.requested",
      "world/build.requested",
    ]);
  });

  it("resolves schedules per ENGINE section 6.1 and exposes the dispatcher and control helpers", () => {
    expect(engine.scheduleHours({ kind: "preset", preset: "launch-week" })).toHaveLength(16);
    expect(engine.scheduleHours({ kind: "custom", hours: [12, 12] })).toEqual([12, 12]);
    for (const fn of [dispatchQueuedRuns, cancelGroupJobs, resumeGroupJobs, createJobEngine]) {
      expect(typeof fn).toBe("function");
    }
  });
});
