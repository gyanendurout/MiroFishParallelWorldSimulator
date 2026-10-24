import { describe, expect, it } from "vitest";

import { pillForPanelStatus, pillForReportStatus, pillForRunStatus } from "./status-pill";

describe("status → pill (UI §5.8)", () => {
  it.each([
    ["queued", "queued"],
    ["running", "running"],
    ["completed", "complete"],
    ["completed_partial", "partial"],
    ["failed", "failed"],
    ["cancelled", "cancelled"],
  ] as const)("maps run status %s to %s", (status, pill) => {
    expect(pillForRunStatus(status)).toBe(pill);
  });

  it("shows a writing report as in progress and a partial report as partial", () => {
    expect(pillForReportStatus("generating")).toBe("writing");
    expect(pillForReportStatus("partial")).toBe("partial");
  });

  it("shows an answering panel as running", () => {
    expect(pillForPanelStatus("running")).toBe("running");
    expect(pillForPanelStatus("completed")).toBe("complete");
  });
});
